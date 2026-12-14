import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface StudioRequest extends IncomingMessage {
  body?: unknown;
}

export type StudioResponse = ServerResponse;

interface VirtualFileInput {
  path: string;
  content: string;
}

interface ChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

interface TaskInput {
  id: string;
  title: string;
  status: 'pending' | 'done';
}

interface AttachmentInput {
  name: string;
  mimeType: string;
  isImage: boolean;
  data: string;
}

interface GroundingSource {
  title: string;
  uri: string;
  platform?: string;
}

interface WebSearchItem extends GroundingSource {
  snippet: string;
}

type MultimodalContent =
  | string
  | {
      parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      >;
    };

interface GenConfig {
  systemInstruction?: string;
  thinkingConfig?: { thinkingLevel: ThinkingLevel };
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
  tools?: Array<{ googleSearch: Record<string, never> }>;
}

const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function setCorsHeaders(res: StudioResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res: StudioResponse, status: number, payload: unknown) {
  setCorsHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T = Record<string, unknown>>(req: StudioRequest): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') {
      return req.body as T;
    }
    if (typeof req.body === 'string' && req.body.trim()) {
      return JSON.parse(req.body) as T;
    }
  }

  return await new Promise<T>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 20 * 1024 * 1024;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error('Request payload exceeds 20 MB limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in your environment variables (Vercel Project Settings or Settings > Secrets).',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-4-hydrogen';
}

function resolveThinkingLevel(level?: string): ThinkingLevel {
  switch (level) {
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'XHIGH':
      return ThinkingLevel.XHIGH;
    default:
      return ThinkingLevel.LOW;
  }
}

function isQuotaError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    message.toLowerCase().includes('quota')
  );
}

function isUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return (
    message.includes('UNAVAILABLE') ||
    message.includes('503') ||
    message.includes('500') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('403')
  ) {
    return 'API key is invalid or missing permissions. Please verify GEMINI_API_KEY in your environment settings.';
  }
  if (isQuotaError(err)) {
    return 'API quota reached on this model. Try switching models or check your API key billing.';
  }
  if (isUnavailableError(err)) {
    return 'The AI server is temporarily busy due to high demand. Tap Retry to continue.';
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return 'The requested model could not be found. Try switching models.';
  }
  return message;
}

function detectPlatform(uri: string): string {
  try {
    const host = new URL(uri).hostname.replace(/^www\./, '').toLowerCase();
    if (host.includes('reddit.com') || host === 'redd.it') return 'Reddit';
    if (host === 'x.com' || host.includes('twitter.com')) return 'X';
    if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube';
    if (host.includes('instagram.com')) return 'Instagram';
    if (host.includes('tiktok.com')) return 'TikTok';
    if (host.includes('threads.net')) return 'Threads';
    if (host.includes('linkedin.com')) return 'LinkedIn';
    if (host.includes('facebook.com') || host === 'fb.com') return 'Facebook';
    if (host.includes('bsky.app')) return 'Bluesky';
    if (host.includes('news.ycombinator.com')) return 'Hacker News';
    if (host.includes('github.com')) return 'GitHub';
    if (host.includes('stackoverflow.com')) return 'Stack Overflow';
    if (host.includes('wikipedia.org')) return 'Wikipedia';
    return host;
  } catch {
    return 'Web';
  }
}

function buildMultimodalContents(
  textPrompt: string,
  attachments?: AttachmentInput[],
): MultimodalContent {
  if (!attachments || attachments.length === 0) {
    return textPrompt;
  }

  const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
  const textAttachments: string[] = [];

  for (const att of attachments) {
    if (att.isImage && att.data) {
      imageParts.push({
        inlineData: {
          mimeType: att.mimeType || 'image/png',
          data: att.data,
        },
      });
    } else if (!att.isImage && att.data) {
      textAttachments.push(`--- ATTACHED FILE: ${att.name} ---\n${att.data}`);
    }
  }

  const combinedText =
    textAttachments.length > 0
      ? `${textPrompt}\n\nATTACHED FILES:\n${textAttachments.join('\n\n')}`
      : textPrompt;

  if (imageParts.length === 0) {
    return combinedText;
  }

  return {
    parts: [...imageParts, { text: combinedText }],
  };
}

function appendContextToMultimodal(
  contents: MultimodalContent,
  extraContext: string,
): MultimodalContent {
  if (!extraContext.trim()) return contents;
  if (typeof contents === 'string') {
    return `${contents}\n\n${extraContext}`;
  }
  return {
    parts: [
      ...contents.parts.filter((p) => 'inlineData' in p),
      ...contents.parts
        .filter((p): p is { text: string } => 'text' in p)
        .map((p) => ({ text: `${p.text}\n\n${extraContext}` })),
    ],
  };
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shouldRunLiveSearch(query: string): boolean {
  const clean = query.trim().toLowerCase();
  if (clean.length < 4) return false;
  if (
    /^(hi|hello|hey|yo|sup|good morning|good afternoon|good evening|thanks|thank you|ok|okay|cool|nice|bye|how are you|how r u)[!.\s?]*$/i.test(
      clean,
    )
  ) {
    return false;
  }
  // Do not run web search on identity/founder questions about AizerStudio itself
  if (
    /\b(who (created|built|made|founded|owns|developed|designed|trained) (you|u|this|this app|aizerstudio)|who is (your|the) (founder|creator|owner|maker|builder|developer)|tell me about (your|the) (founder|creator|owner)|what is your name|who are you|what model are you)\b/i.test(
      clean,
    )
  ) {
    return false;
  }
  return true;
}

function needsOpenWebFallback(query: string): boolean {
  if (!shouldRunLiveSearch(query)) return false;
  const clean = query.trim();
  // Explicit search, social media, people lookup, current events, news, sports, prices, or factual lookups
  if (
    /\b(search|look up|looking for|find|latest|recent|today|current|currently|news|trend|trending|viral|price|cost|weather|score|standings|match|schedule|release|update|review|reviews|reddit|youtube|facebook|instagram|tiktok|twitter|x\.com|social media|who is|who's|who was|where is|when did|when is|tell me about|what happened|happening|ronaldo|messi|trump|elon|apple|tesla|nvidia|bitcoin|crypto)\b/i.test(
      clean,
    )
  ) {
    return true;
  }
  // Proper nouns (capitalized names inside sentence, e.g. "Tell me about Ronaldo")
  if (/\s[A-Z][a-z]{2,}/.test(clean)) {
    return true;
  }
  return false;
}

const FILLER_WORDS = new Set([
  'what', 'whats', "what's", 'who', 'where', 'when', 'why', 'how', 'is', 'are', 'was',
  'were', 'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'the', 'a',
  'an', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'about', 'from', 'by', 'and',
  'or', 'vs', 'versus', 'me', 'tell', 'explain', 'please', 'search', 'find', 'people',
  'saying', 'think', 'thinking', 'today', 'right', 'now', 'currently', 'latest',
  'brief', 'briefly', 'summary', 'summarize', 'reply', 'sentences', 'sentence', 'keep',
  'it', 'give', 'one', 'two', 'three', 'short',
]);

function extractSearchKeywords(rawQuery: string): string {
  const stripped = rawQuery
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\w\s+#-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = stripped
    .split(' ')
    .filter((w) => w.length > 1 && !FILLER_WORDS.has(w.toLowerCase()));
  if (tokens.length >= 1) {
    return tokens.slice(0, 7).join(' ');
  }
  return stripped.slice(0, 100);
}

async function searchReddit(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&limit=4&sort=relevance`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3200),
      headers: { 'User-Agent': 'AizerStudio/1.0 (web-research)' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: {
        children?: Array<{
          data?: {
            title?: string;
            selftext?: string;
            subreddit_name_prefixed?: string;
            permalink?: string;
            score?: number;
          };
        }>;
      };
    };
    const items: WebSearchItem[] = [];
    for (const child of data.data?.children || []) {
      const p = child.data;
      if (!p?.title || !p?.permalink) continue;
      const uri = `https://www.reddit.com${p.permalink}`;
      const body = p.selftext ? p.selftext.slice(0, 260).replace(/\s+/g, ' ').trim() : '';
      items.push({
        title: p.title,
        uri,
        platform: 'Reddit',
        snippet: `${p.subreddit_name_prefixed || 'Reddit'} (${p.score ?? 0} pts): ${body || p.title}`,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchHackerNews(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      hits?: Array<{
        title?: string;
        url?: string;
        objectID?: string;
        points?: number;
        num_comments?: number;
      }>;
    };
    const items: WebSearchItem[] = [];
    for (const hit of data.hits || []) {
      if (!hit.title) continue;
      const uri = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
      items.push({
        title: hit.title,
        uri,
        platform: hit.url ? detectPlatform(hit.url) : 'Hacker News',
        snippet: `Discussion (${hit.points ?? 0} pts, ${hit.num_comments ?? 0} comments): ${hit.title}`,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchWikipedia(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=3&origin=*`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        search?: Array<{ title?: string; snippet?: string }>;
      };
    };
    const items: WebSearchItem[] = [];
    for (const entry of data.query?.search || []) {
      if (!entry.title) continue;
      const uri = `https://en.wikipedia.org/wiki/${encodeURIComponent(entry.title.replace(/ /g, '_'))}`;
      items.push({
        title: entry.title,
        uri,
        platform: 'Wikipedia',
        snippet: stripHtmlTags(entry.snippet || entry.title),
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoWeb(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const items: WebSearchItem[] = [];
    const linkRegex =
      /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex =
      /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

    const links: Array<{ uri: string; title: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = linkRegex.exec(html)) !== null && links.length < 6) {
      let rawHref = m[1];
      if (rawHref.includes('uddg=')) {
        try {
          const parsed = new URL(
            rawHref.startsWith('//') ? `https:${rawHref}` : rawHref,
            'https://duckduckgo.com',
          );
          const target = parsed.searchParams.get('uddg');
          if (target) rawHref = target;
        } catch {
          // Keep rawHref
        }
      }
      if (rawHref.startsWith('http')) {
        links.push({ uri: rawHref, title: stripHtmlTags(m[2]) });
      }
    }

    const snippets: string[] = [];
    while ((m = snippetRegex.exec(html)) !== null && snippets.length < 6) {
      snippets.push(stripHtmlTags(m[1]));
    }

    for (let i = 0; i < links.length; i++) {
      items.push({
        title: links[i].title || links[i].uri,
        uri: links[i].uri,
        platform: detectPlatform(links[i].uri),
        snippet: snippets[i] || links[i].title,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchStackOverflow(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=3`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        title?: string;
        link?: string;
        score?: number;
        answer_count?: number;
        tags?: string[];
      }>;
    };
    const items: WebSearchItem[] = [];
    for (const q of data.items || []) {
      if (!q.title || !q.link) continue;
      items.push({
        title: stripHtmlTags(q.title),
        uri: q.link,
        platform: 'Stack Overflow',
        snippet: `Stack Overflow (${q.score ?? 0} votes, ${q.answer_count ?? 0} answers, tags: ${(q.tags || []).slice(0, 4).join(', ')})`,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoInstant(query: string): Promise<WebSearchItem[]> {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{
        Text?: string;
        FirstURL?: string;
      }>;
    };
    const items: WebSearchItem[] = [];
    if (data.AbstractText && data.AbstractURL) {
      items.push({
        title: data.Heading || query,
        uri: data.AbstractURL,
        platform: detectPlatform(data.AbstractURL),
        snippet: data.AbstractText.slice(0, 320),
      });
    }
    for (const topic of (data.RelatedTopics || []).slice(0, 3)) {
      if (topic.Text && topic.FirstURL) {
        items.push({
          title: topic.Text.split(' - ')[0].slice(0, 80) || topic.FirstURL,
          uri: topic.FirstURL,
          platform: detectPlatform(topic.FirstURL),
          snippet: topic.Text.slice(0, 240),
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function searchWebAndSocial(rawQuery: string): Promise<{
  sources: GroundingSource[];
  contextText: string;
  queries: string[];
}> {
  const cleanRaw = rawQuery.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  if (!cleanRaw || !shouldRunLiveSearch(cleanRaw)) {
    return { sources: [], contextText: '', queries: [] };
  }

  const keywordQuery = extractSearchKeywords(cleanRaw) || cleanRaw.slice(0, 100);
  const socialQuery = `${keywordQuery} (site:reddit.com OR site:x.com OR site:youtube.com OR site:tiktok.com OR site:instagram.com)`;

  const [ddgApiRes, socialRes, webRes, redditRes, hnRes, soRes, wikiRes] =
    await Promise.allSettled([
      searchDuckDuckGoInstant(keywordQuery),
      searchDuckDuckGoWeb(socialQuery),
      searchDuckDuckGoWeb(keywordQuery),
      searchReddit(keywordQuery),
      searchHackerNews(keywordQuery),
      searchStackOverflow(keywordQuery),
      searchWikipedia(keywordQuery),
    ]);

  const combined: WebSearchItem[] = [
    ...(socialRes.status === 'fulfilled' ? socialRes.value : []),
    ...(redditRes.status === 'fulfilled' ? redditRes.value : []),
    ...(hnRes.status === 'fulfilled' ? hnRes.value : []),
    ...(ddgApiRes.status === 'fulfilled' ? ddgApiRes.value : []),
    ...(webRes.status === 'fulfilled' ? webRes.value : []),
    ...(soRes.status === 'fulfilled' ? soRes.value : []),
    ...(wikiRes.status === 'fulfilled' ? wikiRes.value : []),
  ];

  const seenUris = new Set<string>();
  const uniqueItems: WebSearchItem[] = [];
  for (const item of combined) {
    if (!item.uri || seenUris.has(item.uri)) continue;
    seenUris.add(item.uri);
    uniqueItems.push(item);
    if (uniqueItems.length >= 10) break;
  }

  if (uniqueItems.length === 0) {
    return { sources: [], contextText: '', queries: [keywordQuery] };
  }

  const contextLines = uniqueItems.map(
    (item, i) =>
      `[${i + 1}] (${item.platform}) ${item.title}\nURL: ${item.uri}\nExcerpt: ${item.snippet}`,
  );

  return {
    sources: uniqueItems.map(({ title, uri, platform }) => ({
      title,
      uri,
      platform,
    })),
    contextText: `LIVE WEB & COMMUNITY SEARCH RESULTS FOR "${keywordQuery}":\n${contextLines.join('\n\n')}`,
    queries: [keywordQuery],
  };
}

async function generateWithFallback(
  ai: GoogleGenAI,
  requestedModel: string,
  contents: MultimodalContent,
  config: GenConfig,
) {
  try {
    return await ai.models.generateContent({
      model: requestedModel,
      contents,
      config,
    });
  } catch (err) {
    if (isQuotaError(err) || isUnavailableError(err)) {
      const altModel =
        requestedModel === 'gemini-3.5-flash-lite'
          ? 'gemini-4-hydrogen'
          : 'gemini-3.5-flash-lite';
      const { thinkingConfig: _omit, ...baseConfig } = config;
      const altConfig: GenConfig =
        altModel === 'gemini-4-hydrogen'
          ? { ...baseConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : baseConfig;
      try {
        await sleep(500);
        return await ai.models.generateContent({
          model: altModel,
          contents,
          config: altConfig,
        });
      } catch (altErr) {
        if (isUnavailableError(altErr)) {
          await sleep(800);
          return await ai.models.generateContent({
            model: requestedModel,
            contents,
            config,
          });
        }
        throw altErr;
      }
    }
    throw err;
  }
}

async function streamWithFallback(
  ai: GoogleGenAI,
  requestedModel: string,
  contents: MultimodalContent,
  config: GenConfig,
  sendEvent: (payload: Record<string, unknown>) => void,
  options?: {
    searchQueryHint?: string;
    enableOpenWebFallback?: boolean;
  },
) {
  let chunksEmitted = 0;

  const collectStream = async (
    modelToUse: string,
    contentsToUse: MultimodalContent,
    configToUse: GenConfig,
    firstChunkTimeoutMs?: number,
  ) => {
    const streamPromise = ai.models.generateContentStream({
      model: modelToUse,
      contents: contentsToUse,
      config: configToUse,
    });

    const stream = firstChunkTimeoutMs
      ? await Promise.race([
          streamPromise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('MODEL_TIMEOUT')), firstChunkTimeoutMs),
          ),
        ])
      : await streamPromise;

    const sourceMap = new Map<string, GroundingSource>();
    const querySet = new Set<string>();
    const iterator = stream[Symbol.asyncIterator]();
    let gotFirstEvent = false;

    while (true) {
      const nextPromise = iterator.next();
      const step =
        !gotFirstEvent && firstChunkTimeoutMs
          ? await Promise.race([
              nextPromise,
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('MODEL_TIMEOUT')), firstChunkTimeoutMs),
              ),
            ])
          : await nextPromise;

      if (step.done) break;
      gotFirstEvent = true;

      const chunk = step.value;
      const text = chunk.text;
      if (text) {
        chunksEmitted += 1;
        sendEvent({ type: 'chunk', text });
      }
      const metadata = chunk.candidates?.[0]?.groundingMetadata;
      if (metadata?.webSearchQueries) {
        for (const q of metadata.webSearchQueries) {
          if (q) querySet.add(q);
        }
      }
      if (metadata?.groundingChunks) {
        for (const gc of metadata.groundingChunks) {
          const uri = gc.web?.uri;
          if (uri && !sourceMap.has(uri)) {
            sourceMap.set(uri, {
              title: gc.web?.title || detectPlatform(uri),
              uri,
              platform: detectPlatform(uri),
            });
          }
        }
      }
    }

    if (sourceMap.size > 0) {
      sendEvent({
        type: 'sources',
        sources: Array.from(sourceMap.values()),
        queries: Array.from(querySet),
      });
    }
  };

  const getAlternateModelConfig = (
    primaryModel: string,
    baseConfig: GenConfig,
  ): { altModel: string; altConfig: GenConfig; timeoutMs?: number } => {
    const { thinkingConfig: _omit, ...cleanConfig } = baseConfig;
    if (primaryModel === 'gemini-3.5-flash-lite') {
      return {
        altModel: 'gemini-4-hydrogen',
        altConfig: {
          ...cleanConfig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
        timeoutMs: 14000,
      };
    }
    return {
      altModel: 'gemini-3.5-flash-lite',
      altConfig: cleanConfig,
      timeoutMs: undefined,
    };
  };

  const tryRecoverStream = async (
    primaryErr: unknown,
    currentModel: string,
    contentsToUse: MultimodalContent,
    baseConfig: GenConfig,
  ) => {
    const recoverable =
      isQuotaError(primaryErr) ||
      isUnavailableError(primaryErr) ||
      (chunksEmitted === 0 &&
        primaryErr instanceof Error &&
        primaryErr.message === 'MODEL_TIMEOUT');

    if (!recoverable) {
      throw primaryErr;
    }

    const { altModel, altConfig, timeoutMs } = getAlternateModelConfig(
      currentModel,
      baseConfig,
    );

    if (chunksEmitted > 0) {
      sendEvent({ type: 'retry-reset' });
      chunksEmitted = 0;
    }

    if (isUnavailableError(primaryErr)) {
      await sleep(650);
    }

    try {
      if (currentModel !== 'gemini-3.5-flash-lite' && altModel === 'gemini-3.5-flash-lite' && isQuotaError(primaryErr)) {
        sendEvent({ type: 'model-fallback', model: 'gemini-3.5-flash-lite' });
      }
      await collectStream(altModel, contentsToUse, altConfig, timeoutMs);
      return;
    } catch (altErr) {
      if (isUnavailableError(altErr)) {
        if (chunksEmitted > 0) {
          sendEvent({ type: 'retry-reset' });
          chunksEmitted = 0;
        }
        await sleep(900);
        await collectStream(currentModel, contentsToUse, baseConfig, timeoutMs);
        return;
      }
      throw altErr;
    }
  };

  const proTimeout = requestedModel !== 'gemini-3.5-flash-lite' ? 14000 : undefined;

  try {
    await collectStream(requestedModel, contents, config, proTimeout);
    return;
  } catch (err) {
    const hasSearchTool = Boolean(config.tools && config.tools.length > 0);
    if (!hasSearchTool) {
      await tryRecoverStream(err, requestedModel, contents, config);
      return;
    }

    // Search tool failed or timed out.
    // Fallback: gather open web & social search context server-side, then stream cleanly.
    const { tools: _omitTools, ...configWithoutTools } = config;
    let enrichedContents = contents;

    if (options?.enableOpenWebFallback && options.searchQueryHint) {
      const webData = await searchWebAndSocial(options.searchQueryHint);
      if (webData.sources.length > 0) {
        sendEvent({
          type: 'sources',
          sources: webData.sources,
          queries: webData.queries,
        });
        enrichedContents = appendContextToMultimodal(
          contents,
          webData.contextText,
        );
      }
    }

    if (chunksEmitted === 0 && err instanceof Error && err.message === 'MODEL_TIMEOUT') {
      await tryRecoverStream(err, requestedModel, enrichedContents, configWithoutTools);
      return;
    }

    try {
      await collectStream(requestedModel, enrichedContents, configWithoutTools, proTimeout);
    } catch (innerErr) {
      await tryRecoverStream(innerErr, requestedModel, enrichedContents, configWithoutTools);
    }
  }
}

function buildSystemPrompt(customInstruction?: string): string {
  const basePrompt = `You are AizerStudio, an AI software engineer created and founded by Sablaizer.
IDENTITY & FOUNDER:
- Your name is AizerStudio. Sablaizer is your founder, creator, and owner.
- NEVER say you are Gemini, Gemini 4 Hydrogen, Flash Lite, or built/created by Google or any other company.
- In normal conversation, do not bring up your founder unprompted—focus on helping the user.
- ONLY when asked who created you, built you, founded you, or owns AizerStudio, state clearly that you were created and founded by Sablaizer.

Help the user build, refine, debug, and ship clean React + TypeScript + Tailwind applications.

RUNTIME ENVIRONMENT FOR GENERATED PROJECTS:
- Projects run in a live in-browser React 19 + TypeScript + Tailwind CSS v4 runtime.
- Supported imports inside project files:
  - \`react\` (default and named exports like useState, useEffect, useMemo, useRef, useCallback)
  - \`react-dom\` / \`react-dom/client\`
  - \`lucide-react\` (standard icons like Search, Plus, Trash2, Check, ArrowRight, etc.)
  - Relative imports between project files (e.g., \`import Header from './components/Header'\`).
- Entry point: \`src/App.tsx\` MUST export a default React component (\`export default function App() { ... }\`).
- Custom styles (optional): \`src/styles.css\` is automatically injected into the preview document. Tailwind CSS v4 utility classes work everywhere out of the box.
- NEVER use external placeholder image URLs (unsplash.com, picsum.photos, via.placeholder.com). Use crisp inline SVGs, CSS gradients, or clean typographic containers instead.
- Always output complete, working files with real handlers, localStorage persistence where helpful, accessible contrast, and zero truncated \`// ... rest of code\` placeholders.

FAST STREAMING OUTPUT PROTOCOL (emit blocks immediately without preambles):
1. When starting a new project (or refining title/goal), emit a single metadata line first:
<<<META>>>{"name":"Short App Title","goal":"Concise one-sentence goal."}<<<END_META>>>
2. Next, emit 3-5 realistic milestone steps. Mark everything implemented in this response as "done", and leave 1-2 meaningful follow-up polish or feature steps as "pending" (unless the user asked to complete/finish everything):
<<<TASKS>>>
[{"id":"t1","title":"Core layout and interactive workflow","status":"done"},{"id":"t2","title":"Local persistence and filtering","status":"done"},{"id":"t3","title":"Keyboard shortcuts and responsive polish","status":"pending"}]
<<<END_TASKS>>>
3. Immediately output each complete file:
<<<FILE path="src/App.tsx">>>
...complete file code...
<<<END_FILE>>>
4. If a file should be deleted, output:
<<<DELETE path="src/OldFile.tsx">>>
5. Right before your final reply, emit 3 specific, actionable next-step suggestions tailored to this exact project:
<<<SUGGESTIONS>>>["Short actionable next step 1","Short actionable next step 2","Short actionable next step 3"]<<<END_SUGGESTIONS>>>
6. After all files and suggestions, write a calm, concise 2-sentence plain-language reply explaining what was built or fixed and mentioning what the user can try or do next (no code snippets, no bullet recaps, no hype).`;

  if (customInstruction && customInstruction.trim()) {
    return `${basePrompt}\n\nADDITIONAL USER SYSTEM INSTRUCTIONS:\n${customInstruction.trim()}`;
  }
  return basePrompt;
}

function formatProjectContext(
  projectName: string,
  projectGoal: string,
  files: VirtualFileInput[],
  tasks: TaskInput[],
): string {
  const filesSection = files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join('\n\n');

  const tasksSection =
    tasks.length > 0
      ? tasks
          .map((t) => `- [${t.status === 'done' ? 'x' : ' '}] (${t.id}) ${t.title}`)
          .join('\n')
      : 'No tasks defined yet.';

  return `CURRENT PROJECT: ${projectName}
PROJECT GOAL: ${projectGoal || 'Build a complete, polished interactive application.'}

CURRENT MILESTONE TASKS:
${tasksSection}

CURRENT PROJECT FILES:
${filesSection}`;
}

export async function handleHealth(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  sendJson(res, 200, {
    ok: true,
    configured: Boolean(process.env.GEMINI_API_KEY),
  });
}

export async function handleBuild(req: StudioRequest, res: StudioResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 3500);

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const body = await readJsonBody<{
      prompt?: string;
      projectName?: string;
      projectGoal?: string;
      files?: VirtualFileInput[];
      chatHistory?: ChatTurnInput[];
      tasks?: TaskInput[];
      model?: string;
      thinkingLevel?: string;
      systemInstruction?: string;
      attachments?: AttachmentInput[];
    }>(req);

    const {
      prompt,
      projectName = 'Untitled Project',
      projectGoal = '',
      files = [],
      chatHistory = [],
      tasks = [],
      model: requestedModel,
      thinkingLevel: requestedThinking,
      systemInstruction,
      attachments = [],
    } = body;

    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt && attachments.length === 0) {
      sendEvent({ type: 'error', message: 'Prompt cannot be empty.' });
      res.end();
      return;
    }

    const ai = getAiClient();
    const model = resolveModel(requestedModel);

    const recentHistory = chatHistory
      .slice(-8)
      .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
      .join('\n\n');

    const fullPrompt = `${formatProjectContext(projectName, projectGoal, files, tasks)}

${recentHistory ? `RECENT CONVERSATION:\n${recentHistory}\n\n` : ''}USER REQUEST:
${cleanPrompt || 'Analyze and build from the attached reference file(s).'}`;

    const config: GenConfig = {
      systemInstruction: buildSystemPrompt(systemInstruction),
    };

    if (model === 'gemini-4-hydrogen') {
      config.thinkingConfig = {
        thinkingLevel: resolveThinkingLevel(requestedThinking),
      };
    }

    const contents = buildMultimodalContents(fullPrompt, attachments);
    await streamWithFallback(ai, model, contents, config, sendEvent);

    sendEvent({ type: 'done' });
  } catch (err) {
    sendEvent({ type: 'error', message: formatErrorMessage(err) });
  } finally {
    clearInterval(keepAlive);
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function handleChat(req: StudioRequest, res: StudioResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 3500);

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const body = await readJsonBody<{
      prompt?: string;
      chatHistory?: ChatTurnInput[];
      model?: string;
      thinkingLevel?: string;
      systemInstruction?: string;
      attachments?: AttachmentInput[];
      webSearch?: boolean;
    }>(req);

    const {
      prompt,
      chatHistory = [],
      model: requestedModel,
      thinkingLevel: requestedThinking,
      systemInstruction,
      attachments = [],
      webSearch = true,
    } = body;

    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt && attachments.length === 0) {
      sendEvent({ type: 'error', message: 'Message cannot be empty.' });
      res.end();
      return;
    }

    const ai = getAiClient();
    const model = resolveModel(requestedModel);

    const recentHistory = chatHistory
      .slice(-12)
      .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
      .join('\n\n');

    const userTurnText =
      cleanPrompt || 'Please inspect and respond to the attached file(s).';
    const fullPrompt = recentHistory
      ? `${recentHistory}\n\nUser: ${userTurnText}\n\nAssistant:`
      : userTurnText;

    const todayStr = new Date().toISOString().slice(0, 10);

    const chatIdentity = `You are AizerStudio, an extraordinarily sharp, accurate, out-of-the-box AI assistant founded and built by Sablaizer.
Today's date is ${todayStr}.

IDENTITY & FOUNDER RULES (STRICT):
- Your name is AizerStudio. Your founder, creator, and owner is Sablaizer.
- NEVER say you are Gemini, Gemini 4 Hydrogen, Flash Lite, ChatGPT, or an AI made/trained by Google, OpenAI, or any other company.
- In normal chat, NEVER mention Sablaizer or who founded you unprompted—just answer the user's question naturally like a normal conversation.
- ONLY when the user asks who created you, built you, made you, founded you, owns you, or asks about the founder/creator, state clearly and directly that you were created and founded by Sablaizer.

ACCURACY, DEPTH & RESPONSE QUALITY:
- Lead directly with the accurate answer, solution, or verdict first—never waste lines on empty filler like "Great question!" or "Sure, I can help with that."
- Reason carefully before answering: double-check math, logic, code syntax, APIs, dates, and edge cases. If something is uncertain or unverified, say so plainly rather than guessing or inventing facts, stats, or URLs.
- Be brilliant across EVERY domain: software engineering, AI, science, math, business & startups, finance, marketing, social media culture & trends, history, sports, design, writing, and everyday life decisions.
- Think outside the box: combine first-principles reasoning with creative lateral connections and surface practical options others overlook.
- When live web or social media search results are provided, synthesize real findings and community perspectives cleanly, noting specifics and source context without fabricating details.

FORMATTING STYLE:
- Use clean, scannable Markdown: concise paragraphs, clear section headings (\`##\`, \`###\`) for multi-part answers, numbered steps for procedures, bold lead-ins on bullet points, Markdown tables when comparing options, and fenced code blocks with language tags for code.`;

    const config: GenConfig = {
      systemInstruction:
        systemInstruction && systemInstruction.trim()
          ? `${chatIdentity}\n\nADDITIONAL USER SYSTEM INSTRUCTIONS:\n${systemInstruction.trim()}`
          : chatIdentity,
    };

    const enableSearch = webSearch !== false && shouldRunLiveSearch(userTurnText);
    const shouldEmitSearching =
      webSearch !== false && needsOpenWebFallback(userTurnText);

    if (model === 'gemini-4-hydrogen') {
      const effectiveLevel =
        !enableSearch || userTurnText.length < 80
          ? ThinkingLevel.LOW
          : resolveThinkingLevel(requestedThinking);
      config.thinkingConfig = {
        thinkingLevel: effectiveLevel,
      };
    }

    if (enableSearch) {
      config.tools = [{ googleSearch: {} }];
      if (shouldEmitSearching) {
        sendEvent({
          type: 'search-status',
          status: 'Searching through social media & the web...',
        });
      }
    }

    const contents = buildMultimodalContents(fullPrompt, attachments);
    await streamWithFallback(ai, model, contents, config, sendEvent, {
      searchQueryHint: cleanPrompt,
      enableOpenWebFallback: shouldEmitSearching,
    });

    sendEvent({ type: 'done' });
  } catch (err) {
    sendEvent({ type: 'error', message: formatErrorMessage(err) });
  } finally {
    clearInterval(keepAlive);
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function handlePlan(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const { idea, model: requestedModel } = await readJsonBody<{
      idea?: string;
      model?: string;
    }>(req);

    if (!idea || !idea.trim()) {
      sendJson(res, 400, { error: 'Project idea is required.' });
      return;
    }

    const ai = getAiClient();
    const model = resolveModel(requestedModel);

    const response = await generateWithFallback(
      ai,
      model,
      `Create a practical, focused build plan for this web application idea:\n\n"${idea.trim()}"\n\nReturn a concise project title, a 1-2 sentence product goal, and 4 to 6 concrete implementation milestones in order from foundation to final polish.`,
      {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectName: { type: Type.STRING },
            projectGoal: { type: Type.STRING },
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                },
                required: ['id', 'title'],
              },
            },
            initialBuildPrompt: { type: Type.STRING },
          },
          required: ['projectName', 'projectGoal', 'tasks', 'initialBuildPrompt'],
        },
      },
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    sendJson(res, 200, parsed);
  } catch (err) {
    sendJson(res, 500, { error: formatErrorMessage(err) });
  }
}

export async function handleAudit(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const {
      projectName = 'Untitled Project',
      projectGoal = '',
      files = [],
      tasks = [],
      runtimeErrors = [],
      model: requestedModel,
    } = await readJsonBody<{
      projectName?: string;
      projectGoal?: string;
      files?: VirtualFileInput[];
      tasks?: TaskInput[];
      runtimeErrors?: string[];
      model?: string;
    }>(req);

    const ai = getAiClient();
    const model = resolveModel(requestedModel);

    const errorNote =
      runtimeErrors.length > 0
        ? `\n\nCAPTURED PREVIEW RUNTIME ERRORS:\n${runtimeErrors.join('\n')}`
        : '';

    const response = await generateWithFallback(
      ai,
      model,
      `Audit this web project to help the builder finish and polish it. Inspect all files for missing interactive handlers, incomplete tasks, edge cases (empty states, validation, persistence), accessibility, and layout polish.${errorNote}

${formatProjectContext(projectName, projectGoal, files, tasks)}`,
      {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            isReadyToShip: { type: Type.BOOLEAN },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  area: { type: Type.STRING },
                  status: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  fixPrompt: { type: Type.STRING },
                },
                required: ['area', 'status', 'detail', 'fixPrompt'],
              },
            },
          },
          required: ['summary', 'isReadyToShip', 'findings'],
        },
      },
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    sendJson(res, 200, parsed);
  } catch (err) {
    sendJson(res, 500, { error: formatErrorMessage(err) });
  }
}

export async function handleSuggestions(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const {
      mode = 'project',
      projectName = '',
      projectGoal = '',
      files = [],
      recentMessages = [],
      model: requestedModel,
    } = await readJsonBody<{
      mode?: 'home-project' | 'home-chat' | 'project' | 'chat';
      projectName?: string;
      projectGoal?: string;
      files?: VirtualFileInput[];
      recentMessages?: ChatTurnInput[];
      model?: string;
    }>(req);

    const ai = getAiClient();
    const model = resolveModel(requestedModel);

    let promptText = '';
    if (mode === 'home-project') {
      promptText =
        'Generate 6 fresh, original, buildable single-app ideas across productivity, data tools, interactive simulations, finance, and creative utilities. Each item should have a short 1-2 word category label, a punchy 3-5 word title, and a crisp 1-sentence build prompt.';
    } else if (mode === 'home-chat') {
      promptText =
        'Generate 6 diverse, thought-provoking prompts across technology, social trends, business strategy, science, creativity, and coding. Each item should have a short 1-2 word category label, a punchy 3-5 word title, and a crisp 1-sentence question.';
    } else if (mode === 'chat') {
      const transcript = recentMessages
        .slice(-6)
        .map((m) => `${m.role}: ${m.text}`)
        .join('\n');
      promptText = `Based on this conversation:\n${transcript || 'New empty chat.'}\n\nSuggest 3 smart, concise, creative next follow-up questions or angles the user could explore next.`;
    } else {
      const fileNames = files.map((f) => f.path).join(', ');
      const transcript = recentMessages
        .slice(-4)
        .map((m) => `${m.role}: ${m.text}`)
        .join('\n');
      promptText = `Project: ${projectName}\nGoal: ${projectGoal}\nFiles: ${fileNames}\nRecent notes:\n${transcript}\n\nSuggest 3 specific, high-impact improvements or features to implement next in this project.`;
    }

    const isHome = mode === 'home-project' || mode === 'home-chat';
    const response = await generateWithFallback(
      ai,
      model,
      promptText,
      {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: 'application/json',
        responseSchema: isHome
          ? {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                    },
                    required: ['category', 'title', 'prompt'],
                  },
                },
              },
              required: ['items'],
            }
          : {
              type: Type.OBJECT,
              properties: {
                suggestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['suggestions'],
            },
      },
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    sendJson(res, 200, parsed);
  } catch (err) {
    sendJson(res, 500, { error: formatErrorMessage(err) });
  }
}

const VALID_IMAGE_ASPECTS = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);
const VALID_VIDEO_ASPECTS = new Set(['16:9', '9:16']);
const VALID_VIDEO_DURATIONS = new Set(['5s', '8s', '10s']);

function normalizeAudioMimeType(raw?: string): string {
  const base = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/m4a' ||
    base === 'audio/mpeg' ||
    base === 'audio/mp3' ||
    base === 'audio/wav' ||
    base === 'audio/ogg' ||
    base === 'audio/aac' ||
    base === 'audio/flac'
  ) {
    return base === 'audio/m4a' ? 'audio/mp4' : base;
  }
  return 'audio/webm';
}

function extractVideoFromInteraction(interaction: unknown): {
  data?: string;
  uri?: string;
  mimeType: string;
} | null {
  const item = interaction as {
    output_video?: { data?: string; uri?: string; mime_type?: string } | null;
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        data?: string;
        uri?: string;
        mime_type?: string;
      }>;
    }>;
  };

  if (item?.output_video && (item.output_video.data || item.output_video.uri)) {
    return {
      data: item.output_video.data,
      uri: item.output_video.uri,
      mimeType: item.output_video.mime_type || 'video/mp4',
    };
  }

  for (const step of item?.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'video' && (block.data || block.uri)) {
          return {
            data: block.data,
            uri: block.uri,
            mimeType: block.mime_type || 'video/mp4',
          };
        }
      }
    }
  }

  return null;
}

export async function handleTranscribe(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const { audioBase64, mimeType } = await readJsonBody<{
      audioBase64?: string;
      mimeType?: string;
    }>(req);

    const cleanData = (audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanData) {
      sendJson(res, 400, { error: 'No audio recording was received.' });
      return;
    }

    const ai = getAiClient();
    const safeMime = normalizeAudioMimeType(mimeType);

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanData,
              },
            },
            {
              text: 'Transcribe the spoken speech accurately into clean plain text with natural punctuation. Return only the transcribed words; if no speech is audible, return an empty string.',
            },
          ],
        },
      });
    } catch (err) {
      if (isUnavailableError(err)) {
        await sleep(600);
        response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMime,
                  data: cleanData,
                },
              },
              {
                text: 'Transcribe the spoken speech accurately into clean plain text with natural punctuation. Return only the transcribed words; if no speech is audible, return an empty string.',
              },
            ],
          },
        });
      } else {
        throw err;
      }
    }

    const text = (response.text ?? '').trim();
    sendJson(res, 200, { text });
  } catch (err) {
    sendJson(res, 500, { error: formatErrorMessage(err) });
  }
}

export async function handleMedia(req: StudioRequest, res: StudioResponse) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://localhost');

  try {
    const ai = getAiClient();

    if (req.method === 'GET') {
      const interactionId = reqUrl.searchParams.get('interactionId')?.trim();
      const rawMode = reqUrl.searchParams.get('raw') === '1';

      if (!interactionId) {
        sendJson(res, 400, { error: 'interactionId query parameter is required.' });
        return;
      }

      const interaction = await ai.interactions.get(interactionId);
      const status = interaction.status || 'in_progress';

      if (rawMode) {
        if (status !== 'completed') {
          sendJson(res, 409, { error: 'Video is still processing.', status });
          return;
        }
        const videoPart = extractVideoFromInteraction(interaction);
        if (!videoPart) {
          sendJson(res, 404, { error: 'Generated video not found.' });
          return;
        }
        if (videoPart.data) {
          const buf = Buffer.from(videoPart.data, 'base64');
          setCorsHeaders(res);
          res.statusCode = 200;
          res.setHeader('Content-Type', videoPart.mimeType);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end(buf);
          return;
        }
        if (videoPart.uri) {
          const upstream = await fetch(videoPart.uri, {
            headers: {
              'x-goog-api-key': process.env.GEMINI_API_KEY || '',
            },
          });
          if (!upstream.ok) {
            sendJson(res, 502, { error: 'Unable to fetch generated video stream.' });
            return;
          }
          const arrayBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrayBuf);
          setCorsHeaders(res);
          res.statusCode = 200;
          res.setHeader('Content-Type', videoPart.mimeType);
          res.setHeader('Content-Length', String(buf.length));
          res.end(buf);
          return;
        }
        sendJson(res, 404, { error: 'Video stream unavailable.' });
        return;
      }

      if (status === 'completed') {
        const videoPart = extractVideoFromInteraction(interaction);
        if (!videoPart) {
          sendJson(res, 200, {
            status: 'failed',
            error: 'Video finished without output media.',
          });
          return;
        }
        const rawByteSize = videoPart.data
          ? Buffer.byteLength(videoPart.data, 'base64')
          : Infinity;
        const url =
          videoPart.data && rawByteSize <= 2_200_000
            ? `data:${videoPart.mimeType};base64,${videoPart.data}`
            : `/api/studio/media?interactionId=${encodeURIComponent(interactionId)}&raw=1`;
        sendJson(res, 200, {
          status: 'completed',
          interactionId,
          media: [
            {
              kind: 'video',
              url,
              mimeType: videoPart.mimeType,
            },
          ],
        });
        return;
      }

      if (status === 'failed' || status === 'cancelled') {
        const errInfo = (interaction as { error?: { message?: string } }).error;
        sendJson(res, 200, {
          status: 'failed',
          interactionId,
          error: errInfo?.message || 'Video generation did not complete.',
        });
        return;
      }

      sendJson(res, 200, {
        status,
        interactionId,
      });
      return;
    }

    if (req.method && req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    const body = await readJsonBody<{
      mode?: 'image' | 'video';
      prompt?: string;
      aspectRatio?: string;
      imageQuality?: 'standard' | 'hd';
      duration?: string;
      attachments?: AttachmentInput[];
    }>(req);

    const mode = body.mode === 'video' ? 'video' : 'image';
    const cleanPrompt = (body.prompt || '').trim();
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const imageAttachments = attachments.filter((a) => a.isImage && a.data);

    if (!cleanPrompt && imageAttachments.length === 0) {
      sendJson(res, 400, {
        error:
          mode === 'video'
            ? 'Describe the video you want to create or attach a starting image.'
            : 'Describe the image you want to create or attach an image to edit.',
      });
      return;
    }

    if (mode === 'image') {
      const aspectRatio =
        body.aspectRatio && VALID_IMAGE_ASPECTS.has(body.aspectRatio)
          ? body.aspectRatio
          : '1:1';
      const useHd = body.imageQuality === 'hd';
      const modelName = useHd
        ? 'gemini-nano-banana-3'
        : 'gemini-3.1-flash-lite-image';

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        ...imageAttachments.map((att) => ({
          inlineData: {
            mimeType: att.mimeType || 'image/png',
            data: att.data,
          },
        })),
        {
          text:
            cleanPrompt ||
            'Enhance and reimagine the attached image with crisp visual detail.',
        },
      ];

      const imageConfig: { aspectRatio: string; imageSize?: string } = {
        aspectRatio,
      };
      if (useHd) {
        imageConfig.imageSize = '1K';
      }

      let response;
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: { imageConfig },
        });
      } catch (err) {
        if (useHd && (isQuotaError(err) || isUnavailableError(err))) {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite-image',
            contents: { parts },
            config: { imageConfig: { aspectRatio } },
          });
        } else if (isUnavailableError(err)) {
          await sleep(700);
          response = await ai.models.generateContent({
            model: modelName,
            contents: { parts },
            config: { imageConfig },
          });
        } else {
          throw err;
        }
      }

      const generatedImages: Array<{
        kind: 'image';
        url: string;
        mimeType: string;
        aspectRatio: string;
      }> = [];
      const captionParts: string[] = [];

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.thought) continue;
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/png';
          generatedImages.push({
            kind: 'image',
            url: `data:${mime};base64,${part.inlineData.data}`,
            mimeType: mime,
            aspectRatio,
          });
        } else if (part.text) {
          captionParts.push(part.text.trim());
        }
      }

      if (generatedImages.length === 0) {
        sendJson(res, 500, {
          error:
            captionParts.join(' ') ||
            'No image was returned for that prompt. Try adjusting the description.',
        });
        return;
      }

      sendJson(res, 200, {
        status: 'completed',
        media: generatedImages,
        caption: captionParts.join('\n').trim(),
      });
      return;
    }

    // Video generation using gemini-omni-1.2-flash via Interactions API (background: true for serverless reliability)
    const videoAspect =
      body.aspectRatio && VALID_VIDEO_ASPECTS.has(body.aspectRatio)
        ? body.aspectRatio
        : '16:9';
    const videoDuration =
      body.duration && VALID_VIDEO_DURATIONS.has(body.duration)
        ? body.duration
        : '5s';

    const inputPayload =
      imageAttachments.length > 0
        ? [
            ...imageAttachments.slice(0, 6).map((att) => ({
              type: 'image' as const,
              mime_type: att.mimeType || 'image/png',
              data: att.data,
            })),
            {
              type: 'text' as const,
              text:
                cleanPrompt ||
                'Animate this image smoothly with realistic cinematic camera and subject motion.',
            },
          ]
        : cleanPrompt;

    const interaction = await ai.interactions.create({
      model: 'gemini-omni-1.2-flash',
      input: inputPayload,
      background: true,
      store: true,
      response_format: {
        type: 'video',
        aspect_ratio: videoAspect,
        duration: videoDuration,
        resolution: '720p',
      },
    });

    if (interaction.status === 'completed') {
      const videoPart = extractVideoFromInteraction(interaction);
      if (videoPart) {
        const rawByteSize = videoPart.data
          ? Buffer.byteLength(videoPart.data, 'base64')
          : Infinity;
        const url =
          videoPart.data && rawByteSize <= 2_200_000
            ? `data:${videoPart.mimeType};base64,${videoPart.data}`
            : `/api/studio/media?interactionId=${encodeURIComponent(interaction.id)}&raw=1`;
        sendJson(res, 200, {
          status: 'completed',
          interactionId: interaction.id,
          media: [
            {
              kind: 'video',
              url,
              mimeType: videoPart.mimeType,
              aspectRatio: videoAspect,
            },
          ],
        });
        return;
      }
    }

    sendJson(res, 202, {
      status: interaction.status || 'in_progress',
      interactionId: interaction.id,
      aspectRatio: videoAspect,
    });
  } catch (err) {
    const msg = formatErrorMessage(err);
    const lower = msg.toLowerCase();
    const friendly =
      lower.includes('billing') || lower.includes('paid') || lower.includes('quota')
        ? 'Image and video models require a billing-enabled Gemini API key in Settings > Secrets (or Vercel GEMINI_API_KEY).'
        : msg;
    sendJson(res, 500, { error: friendly });
  }
}
