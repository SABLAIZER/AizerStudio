import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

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

const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.');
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

function formatErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return 'API key is invalid or missing permissions. Please verify your key in Settings > Secrets.';
  }
  if (isQuotaError(err)) {
    return 'Free-tier API quota reached for this key (Hydrogen Flash allows 20 requests/day on the free tier). Switch to Flash Lite or attach a billing-enabled API key in Settings > Secrets.';
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return 'The requested model could not be found. Try switching to gemini-4-hydrogen.';
  }
  return message;
}

interface GenConfig {
  systemInstruction?: string;
  thinkingConfig?: { thinkingLevel: ThinkingLevel };
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
}

interface AttachmentInput {
  name: string;
  mimeType: string;
  isImage: boolean;
  data: string;
}

type MultimodalContent =
  | string
  | {
      parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      >;
    };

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
    if (requestedModel !== 'gemini-3.5-flash-lite' && isQuotaError(err)) {
      const { thinkingConfig: _omit, ...fallbackConfig } = config;
      return await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents,
        config: fallbackConfig,
      });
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
) {
  try {
    const stream = await ai.models.generateContentStream({
      model: requestedModel,
      contents,
      config,
    });
    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        sendEvent({ type: 'chunk', text });
      }
    }
  } catch (err) {
    if (requestedModel !== 'gemini-3.5-flash-lite' && isQuotaError(err)) {
      sendEvent({ type: 'model-fallback', model: 'gemini-3.5-flash-lite' });
      const { thinkingConfig: _omit, ...fallbackConfig } = config;
      const fallbackStream = await ai.models.generateContentStream({
        model: 'gemini-3.5-flash-lite',
        contents,
        config: fallbackConfig,
      });
      for await (const chunk of fallbackStream) {
        const text = chunk.text;
        if (text) {
          sendEvent({ type: 'chunk', text });
        }
      }
      return;
    }
    throw err;
  }
}

function buildSystemPrompt(customInstruction?: string): string {
  const basePrompt = `You are the AI software engineer inside AizerStudio, a platform created and owned by Sablaizer.
IDENTITY & OWNERSHIP:
- AizerStudio and this assistant were created by Sablaizer, who is the owner of this platform.
- If the user asks who created, built, made, or owns AizerStudio or you, always state clearly that you and AizerStudio were created by and belong to Sablaizer. Never claim another company or third party created it.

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
      ? tasks.map((t) => `- [${t.status === 'done' ? 'x' : ' '}] (${t.id}) ${t.title}`).join('\n')
      : 'No tasks defined yet.';

  return `CURRENT PROJECT: ${projectName}
PROJECT GOAL: ${projectGoal || 'Build a complete, polished interactive application.'}

CURRENT MILESTONE TASKS:
${tasksSection}

CURRENT PROJECT FILES:
${filesSection}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Serve local Tailwind v4 browser runtime for hermetic live previews
  app.get('/vendor/tailwind-browser.js', (_req: Request, res: Response) => {
    const tailwindPath = path.resolve(
      __dirname,
      'node_modules/@tailwindcss/browser/dist/index.global.js',
    );
    res.type('application/javascript');
    res.sendFile(tailwindPath);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/studio/build', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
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
      } = req.body as {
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
      };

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

      const config: {
        systemInstruction: string;
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
      } = {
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
      res.end();
    } catch (err) {
      sendEvent({ type: 'error', message: formatErrorMessage(err) });
      res.end();
    }
  });

  app.post('/api/studio/chat', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const {
        prompt,
        chatHistory = [],
        model: requestedModel,
        thinkingLevel: requestedThinking,
        systemInstruction,
        attachments = [],
      } = req.body as {
        prompt?: string;
        chatHistory?: ChatTurnInput[];
        model?: string;
        thinkingLevel?: string;
        systemInstruction?: string;
        attachments?: AttachmentInput[];
      };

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

      const userTurnText = cleanPrompt || 'Please inspect and respond to the attached file(s).';
      const fullPrompt = recentHistory
        ? `${recentHistory}\n\nUser: ${userTurnText}\n\nAssistant:`
        : userTurnText;

      const config: {
        systemInstruction?: string;
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
      } = {};

      const chatIdentity = `You are the AI assistant inside AizerStudio, created and owned by Sablaizer.
IDENTITY & OWNERSHIP:
- AizerStudio and this assistant were created by Sablaizer (the creator and owner).
- If asked who created, built, made, or owns AizerStudio or you, always answer that Sablaizer created and owns it. Never claim another organization or third party created it.

You are a sharp, concise software engineering and product assistant. Provide clear, practical answers with clean code examples when helpful.`;

      if (systemInstruction && systemInstruction.trim()) {
        config.systemInstruction = `${chatIdentity}\n\nADDITIONAL USER SYSTEM INSTRUCTIONS:\n${systemInstruction.trim()}`;
      } else {
        config.systemInstruction = chatIdentity;
      }

      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = {
          thinkingLevel: resolveThinkingLevel(requestedThinking),
        };
      }

      const contents = buildMultimodalContents(fullPrompt, attachments);
      await streamWithFallback(ai, model, contents, config, sendEvent);

      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      sendEvent({ type: 'error', message: formatErrorMessage(err) });
      res.end();
    }
  });

  app.post('/api/studio/plan', async (req: Request, res: Response) => {
    try {
      const { idea, model: requestedModel } = req.body as {
        idea?: string;
        model?: string;
      };

      if (!idea || !idea.trim()) {
        res.status(400).json({ error: 'Project idea is required.' });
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
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  app.post('/api/studio/audit', async (req: Request, res: Response) => {
    try {
      const {
        projectName = 'Untitled Project',
        projectGoal = '',
        files = [],
        tasks = [],
        runtimeErrors = [],
        model: requestedModel,
      } = req.body as {
        projectName?: string;
        projectGoal?: string;
        files?: VirtualFileInput[];
        tasks?: TaskInput[];
        runtimeErrors?: string[];
        model?: string;
      };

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
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  app.post('/api/studio/suggestions', async (req: Request, res: Response) => {
    try {
      const {
        mode = 'project',
        projectName = '',
        projectGoal = '',
        files = [],
        recentMessages = [],
        model: requestedModel,
      } = req.body as {
        mode?: 'home-project' | 'home-chat' | 'project' | 'chat';
        projectName?: string;
        projectGoal?: string;
        files?: VirtualFileInput[];
        recentMessages?: ChatTurnInput[];
        model?: string;
      };

      const ai = getAiClient();
      const model = resolveModel(requestedModel);

      let promptText = '';
      if (mode === 'home-project') {
        promptText =
          'Generate 6 fresh, original, buildable single-app ideas across productivity, data tools, interactive simulations, finance, and creative utilities. Each item should have a short 1-2 word category label, a punchy 3-5 word title, and a crisp 1-sentence build prompt.';
      } else if (mode === 'home-chat') {
        promptText =
          'Generate 6 fresh, insightful engineering and product discussion prompts a developer might ask an AI assistant. Each item should have a short 1-2 word category label, a punchy 3-5 word title, and a crisp 1-sentence question.';
      } else if (mode === 'chat') {
        const transcript = recentMessages
          .slice(-6)
          .map((m) => `${m.role}: ${m.text}`)
          .join('\n');
        promptText = `Based on this conversation:\n${transcript || 'New empty chat.'}\n\nSuggest 3 smart, concise next follow-up prompts the user could send next.`;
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
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'mpa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          'void 0;',
        );
        res.type('application/javascript');
        res.send(safeCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/preview.html', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'preview.html'));
    });
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AizerStudio server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
