import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import type {
  ChatAttachment,
  ChatMessage,
  ModelId,
  ThinkingLevelOption,
} from '../types/studio';
import { formatFileSize, readFilesAsAttachments } from '../utils/attachments';
import FormattedMessage from './FormattedMessage';

export interface MediaRequestOptions {
  mode?: 'chat' | 'image' | 'video';
  aspectRatio?: string;
  imageQuality?: 'standard' | 'hd';
  duration?: string;
}

interface ChatWorkspaceProps {
  chatTitle: string;
  messages: ChatMessage[];
  model: ModelId;
  onChangeModel: (m: ModelId) => void;
  thinkingLevel: ThinkingLevelOption;
  onChangeThinkingLevel: (t: ThinkingLevelOption) => void;
  systemInstruction: string;
  onChangeSystemInstruction: (s: string) => void;
  onSendMessage: (
    text: string,
    attachments?: ChatAttachment[],
    mediaOptions?: MediaRequestOptions,
  ) => void;
  onRegenerateLast: () => void;
  onClearChat: () => void;
  onStopStream: () => void;
  isStreaming: boolean;
  onConvertToProject: () => Promise<void>;
  isConverting: boolean;
  onRefreshChatSuggestions: (msgId: string) => Promise<void>;
  isRefreshingSuggestions: boolean;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
}

const STARTER_CHAT_PROMPTS = [
  {
    label: 'Trending right now',
    kind: 'send' as const,
    prompt: 'Search Reddit, X, and the web for the biggest AI, tech, and culture discussions happening right now.',
  },
  {
    label: 'Create an image',
    kind: 'image' as const,
    prompt: 'A cinematic sunset over a futuristic coastal city with warm golden reflections',
  },
  {
    label: 'Create a video',
    kind: 'video' as const,
    prompt: 'Slow cinematic drone shot gliding over misty emerald mountains at sunrise',
  },
  {
    label: 'Think outside the box',
    kind: 'send' as const,
    prompt: 'Think outside the box and give me 5 original startup or product ideas nobody is building yet.',
  },
];

const CHAT_QUICK_ACTIONS = [
  {
    label: 'Search web & social consensus',
    prompt: 'Search across the web, Reddit, X, and community discussions to give me the real-world consensus and latest updates on: ',
  },
  {
    label: 'Think outside the box',
    prompt: 'Challenge standard assumptions and give me creative, unconventional, first-principles ideas for: ',
  },
  {
    label: 'Inspect attached code or image',
    prompt: 'Analyze the attached file or screenshot carefully for issues, improvements, and actionable next steps.',
  },
  {
    label: 'Compare options in a table',
    prompt: 'Compare the best options side-by-side in a clear table with pros, cons, and a concrete recommendation for: ',
  },
];

const PERSONA_PRESETS = [
  {
    name: 'All-Round Genius',
    instruction: '',
  },
  {
    name: 'Out-of-the-Box',
    instruction:
      'Think laterally and creatively. Challenge conventional assumptions, connect insights from unrelated fields, and offer bold unconventional solutions alongside practical steps.',
  },
  {
    name: 'Social & Trends',
    instruction:
      'Synthesize live discussions from Reddit, X, YouTube, TikTok, and tech/creator communities. Highlight public sentiment and real user experiences clearly.',
  },
  {
    name: 'Business Strategist',
    instruction:
      'Analyze ideas like a sharp founder and strategist: evaluate positioning, distribution, unit economics, and asymmetric advantages.',
  },
  {
    name: 'Senior Engineer',
    instruction:
      'Provide clean, production-grade TypeScript, architecture, debugging, and performance insights with verified code examples.',
  },
  {
    name: 'Concise & Direct',
    instruction:
      'Be maximally concise and direct. Give the exact answer upfront with minimal prose and bulleted facts.',
  },
];

function AizerEmblem({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-slate-900 dark:text-[#ECECEC] shrink-0"
    >
      <rect
        x="3"
        y="3"
        width="8"
        height="8"
        rx="2"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect
        x="13"
        y="3"
        width="8"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect
        x="3"
        y="13"
        width="18"
        height="8"
        rx="2"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

const SEARCH_PLATFORMS = ['YouTube', 'Facebook', 'Instagram', 'X', 'Reddit'] as const;

function SocialCircleBadge({
  platform,
  size = 'sm',
}: {
  platform?: string;
  size?: 'sm' | 'md';
}) {
  const norm = (platform || 'Web').toLowerCase();
  const dim = size === 'md' ? 'w-6 h-6' : 'w-[18px] h-[18px]';
  const iconDim = size === 'md' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5';

  if (norm.includes('youtube')) {
    return (
      <span
        title="YouTube"
        className={`${dim} rounded-full bg-[#FF0000] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconDim} aria-hidden="true">
          <path d="M9.5 7.5v9l7-4.5-7-4.5z" />
        </svg>
      </span>
    );
  }

  if (norm.includes('facebook')) {
    return (
      <span
        title="Facebook"
        className={`${dim} rounded-full bg-[#1877F2] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconDim} aria-hidden="true">
          <path d="M14.5 9H17V5.5h-2.5c-2.5 0-4 1.5-4 4V11H8v3.5h2.5V21H14v-6.5h2.6l.4-3.5H14V9.5c0-.3.2-.5.5-.5z" />
        </svg>
      </span>
    );
  }

  if (norm.includes('instagram')) {
    return (
      <span
        title="Instagram"
        className={`${dim} rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={iconDim} aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4.5" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
      </span>
    );
  }

  if (norm === 'x' || norm.includes('twitter')) {
    return (
      <span
        title="X"
        className={`${dim} rounded-full bg-[#111111] dark:bg-black text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconDim} aria-hidden="true">
          <path d="M18.2 4H21l-6.3 7.2L22 20h-5.8l-4.5-5.9L6.5 20H3.7l6.7-7.7L3.4 4h5.9l4.1 5.4L18.2 4zm-1 14.3h1.6L8.3 5.6H6.6l10.6 12.7z" />
        </svg>
      </span>
    );
  }

  if (norm.includes('reddit')) {
    return (
      <span
        title="Reddit"
        className={`${dim} rounded-full bg-[#FF4500] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconDim} aria-hidden="true">
          <circle cx="12" cy="13" r="6" />
          <circle cx="9.8" cy="12.5" r="1.1" fill="#FF4500" />
          <circle cx="14.2" cy="12.5" r="1.1" fill="#FF4500" />
        </svg>
      </span>
    );
  }

  if (norm.includes('tiktok')) {
    return (
      <span
        title="TikTok"
        className={`${dim} rounded-full bg-[#111827] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconDim} aria-hidden="true">
          <path d="M15 4v9.2a3.8 3.8 0 1 1-2.8-3.6v2.3a1.6 1.6 0 1 0 1 1.5V4H15c.3 1.9 1.6 3.3 3.5 3.6V9.8c-1.4-.2-2.6-.9-3.5-2z" />
        </svg>
      </span>
    );
  }

  return (
    <span
      title={platform || 'Web'}
      className={`${dim} rounded-full bg-slate-700 dark:bg-[#404040] text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#212121] shrink-0`}
    >
      <Globe className={iconDim} />
    </span>
  );
}

export default function ChatWorkspace({
  chatTitle,
  messages,
  model,
  onChangeModel,
  thinkingLevel,
  onChangeThinkingLevel,
  systemInstruction,
  onChangeSystemInstruction,
  onSendMessage,
  onRegenerateLast,
  onClearChat,
  onStopStream,
  isStreaming,
  onConvertToProject,
  isConverting,
  onRefreshChatSuggestions,
  isRefreshingSuggestions,
  webSearchEnabled,
  onToggleWebSearch,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showRunSettings, setShowRunSettings] = useState(false);
  const [sourcesMsgId, setSourcesMsgId] = useState<string | null>(null);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [showPromptMenu, setShowPromptMenu] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  const [mediaMode, setMediaMode] = useState<'chat' | 'image' | 'video'>('chat');
  const [imageAspect, setImageAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3'>('1:1');
  const [imageQuality, setImageQuality] = useState<'standard' | 'hd'>('standard');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoDuration, setVideoDuration] = useState<'5s' | '8s' | '10s'>('5s');

  const prefersReducedMotion = useReducedMotion();

  const feedEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const voice = useVoiceDictation((transcript) => {
    setInput((prev) => (prev ? `${prev.trimEnd()} ${transcript}` : transcript));
    requestAnimationFrame(() => textareaRef.current?.focus());
  });

  const ttsSupported = useMemo(() => {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Auto-resize composer textarea cleanly like ChatGPT
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    setAttachError(null);
    const remainingSlots = Math.max(0, 6 - attachments.length);
    if (remainingSlots === 0) {
      setAttachError('Maximum of 6 attachments per message.');
      return;
    }
    const { attachments: parsed, errors } = await readFilesAsAttachments(
      Array.from(fileList).slice(0, remainingSlots),
    );
    if (parsed.length > 0) {
      setAttachments((prev) => [...prev, ...parsed].slice(0, 6));
    }
    if (errors.length > 0) {
      setAttachError(errors[0]);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;
    const outgoingText = trimmed;
    const outgoingAttachments = attachments.length > 0 ? [...attachments] : undefined;
    const options: MediaRequestOptions | undefined =
      mediaMode === 'image'
        ? { mode: 'image', aspectRatio: imageAspect, imageQuality }
        : mediaMode === 'video'
          ? { mode: 'video', aspectRatio: videoAspect, duration: videoDuration }
          : undefined;

    setInput('');
    setAttachments([]);
    setAttachError(null);
    setShowPromptMenu(false);
    if (voice.status === 'recording') {
      voice.stopRecording();
    }
    onSendMessage(outgoingText, outgoingAttachments, options);
  };

  const handleUseGeneratedImageInComposer = (
    url: string,
    mimeType: string,
    targetMode: 'image' | 'video',
  ) => {
    const commaIdx = url.indexOf(',');
    if (commaIdx < 0) return;
    const base64Data = url.slice(commaIdx + 1);
    const ext = mimeType.includes('jpeg') ? 'jpg' : 'png';
    const nextAttachment: ChatAttachment = {
      id: `gen_${Date.now()}`,
      name: `aizer-frame.${ext}`,
      mimeType,
      size: Math.round((base64Data.length * 3) / 4),
      isImage: true,
      data: base64Data,
      previewUrl: url,
    };
    setAttachments([nextAttachment]);
    setMediaMode(targetMode);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      await handleFilesSelected(pastedFiles);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFilesSelected(e.dataTransfer.files);
    }
  };

  const toggleReadAloud = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[#*_`]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportMarkdown = () => {
    if (messages.length === 0) return;
    const md = [
      `# ${chatTitle || 'AizerStudio Chat'}`,
      '',
      ...messages.map((m) => {
        const who = m.role === 'user' ? 'User' : 'AizerStudio';
        const attLine =
          m.attachments && m.attachments.length > 0
            ? `\n_Attachments: ${m.attachments.map((a) => a.name).join(', ')}_\n`
            : '';
        return `## ${who}\n${attLine}\n${m.text}\n`;
      }),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(chatTitle || 'aizerstudio-chat').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const lastMessage = messages[messages.length - 1];
  const canSend = Boolean((input.trim() || attachments.length > 0) && !isStreaming);
  const modelLabel = model === 'gemini-4-hydrogen' ? 'Pro' : 'Fast';
  const activeSourcesMsg = useMemo(
    () => messages.find((m) => m.id === sourcesMsgId && m.sources && m.sources.length > 0) || null,
    [messages, sourcesMsgId],
  );

  const composerNode = (
    <form onSubmit={handleSubmit} className="w-full max-w-[48rem] mx-auto space-y-2">
      {/* Quick Prompt Helpers Popover */}
      <AnimatePresence initial={false}>
        {showPromptMenu && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl bg-white dark:bg-[#2A2A2A] border border-black/10 dark:border-white/10 shadow-xl overflow-hidden"
          >
            <div className="px-4 py-2 border-b border-black/5 dark:border-white/10 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                Prompt Helpers
              </span>
              <button
                type="button"
                onClick={() => setShowPromptMenu(false)}
                className="text-[11px] text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1">
              {CHAT_QUICK_ACTIONS.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => {
                    setInput((prev) => (prev ? `${prev}\n${act.prompt}` : act.prompt));
                    setShowPromptMenu(false);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  className="text-left px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-[#ECECEC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {act.label}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(attachError || voice.error) && (
        <div className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{voice.error || attachError}</span>
          <button
            type="button"
            onClick={() => {
              setAttachError(null);
              voice.clearError();
            }}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ChatGPT-style Floating Rounded Composer */}
      <div className="rounded-[26px] bg-[#F4F4F4] dark:bg-[#2F2F2F] border border-black/[0.08] dark:border-white/[0.08] focus-within:border-black/20 dark:focus-within:border-white/20 transition-colors px-4 pt-3 pb-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_20px_rgba(0,0,0,0.28)]">
        {/* Active Image or Video Creation Options Bar */}
        {mediaMode !== 'chat' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-black/5 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 dark:text-white pr-1">
                {mediaMode === 'image' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-[#0B57D0] dark:text-[#8AB4F8]" />
                ) : (
                  <Video className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                )}
                <span>{mediaMode === 'image' ? 'Image' : 'Video'}</span>
              </span>

              {mediaMode === 'image' ? (
                <>
                  {(['1:1', '16:9', '9:16', '4:3'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setImageAspect(ratio)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                        imageAspect === ratio
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                          : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-[#CCCCCC] hover:bg-black/10 dark:hover:bg-white/15'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setImageQuality((q) => (q === 'standard' ? 'hd' : 'standard'))
                    }
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      imageQuality === 'hd'
                        ? 'bg-[#0B57D0] dark:bg-[#8AB4F8] text-white dark:text-[#062E6F]'
                        : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-[#CCCCCC]'
                    }`}
                  >
                    {imageQuality === 'hd' ? 'HD' : 'Fast'}
                  </button>
                </>
              ) : (
                <>
                  {(['16:9', '9:16'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setVideoAspect(ratio)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                        videoAspect === ratio
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                          : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-[#CCCCCC] hover:bg-black/10 dark:hover:bg-white/15'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                  {(['5s', '8s', '10s'] as const).map((dur) => (
                    <button
                      key={dur}
                      type="button"
                      onClick={() => setVideoDuration(dur)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                        videoDuration === dur
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                          : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-[#CCCCCC] hover:bg-black/10 dark:hover:bg-white/15'
                      }`}
                    >
                      {dur}
                    </button>
                  ))}
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMediaMode('chat')}
              className="p-0.5 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              aria-label="Exit media mode"
              title="Back to normal chat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Staged Attachment Previews */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 pb-2.5 mb-2 border-b border-black/5 dark:border-white/10">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#212121] px-2.5 py-1.5 text-xs"
              >
                {att.isImage && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-7 h-7 rounded-md object-cover shrink-0"
                  />
                ) : (
                  <FileCode2 className="w-4 h-4 text-slate-700 dark:text-[#ECECEC] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-slate-800 dark:text-[#ECECEC] truncate max-w-[140px]">
                    {att.name}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="p-0.5 rounded text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={
            voice.status === 'recording'
              ? 'Listening... tap stop when done speaking'
              : voice.status === 'transcribing'
                ? 'Transcribing voice...'
                : mediaMode === 'image'
                  ? 'Describe an image to create, or attach a photo to edit...'
                  : mediaMode === 'video'
                    ? 'Describe a video scene, or attach an image to animate...'
                    : 'Ask anything'
          }
          className="w-full bg-transparent text-[15px] text-slate-900 dark:text-[#ECECEC] placeholder:text-slate-500 dark:placeholder:text-[#8E8E8E] focus:outline-none resize-none leading-relaxed min-h-[28px] max-h-[200px] py-0.5"
        />

        <div className="flex items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach image or code file"
              aria-label="Attach files"
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 dark:text-[#CDCDCD] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMediaMode('chat');
                onToggleWebSearch();
              }}
              title={
                webSearchEnabled
                  ? 'Live Web & Social Search is ON'
                  : 'Live Web & Social Search is OFF'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                mediaMode === 'chat' && webSearchEnabled
                  ? 'bg-[#E5F0FF] dark:bg-[#1E3A5F] text-[#0B57D0] dark:text-[#8AB4F8]'
                  : 'text-slate-600 dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMediaMode((m) => (m === 'image' ? 'chat' : 'image'))
              }
              title="Generate or edit an image"
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                mediaMode === 'image'
                  ? 'bg-[#E5F0FF] dark:bg-[#1E3A5F] text-[#0B57D0] dark:text-[#8AB4F8]'
                  : 'text-slate-600 dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Image</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMediaMode((m) => (m === 'video' ? 'chat' : 'video'))
              }
              title="Create a video or animate an image"
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                mediaMode === 'video'
                  ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                  : 'text-slate-600 dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPromptMenu((s) => !s)}
              title="Prompt helpers"
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                showPromptMenu
                  ? 'bg-black/10 dark:bg-white/15 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-[#B4B4B4] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Helpers</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={voice.toggleRecording}
              disabled={isStreaming || voice.status === 'transcribing'}
              title={
                voice.status === 'recording'
                  ? 'Stop recording and transcribe'
                  : voice.status === 'transcribing'
                    ? 'Transcribing speech...'
                    : 'Dictate with microphone'
              }
              aria-label={
                voice.status === 'recording' ? 'Stop voice recording' : 'Voice input'
              }
              className={`h-8 rounded-full flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                voice.status === 'recording'
                  ? 'px-2.5 bg-red-500/15 text-red-600 dark:text-red-400'
                  : 'w-8 text-slate-600 dark:text-[#CDCDCD] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {voice.status === 'transcribing' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : voice.status === 'recording' ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-[11px] font-medium tabular-nums">
                    {voice.elapsedSeconds}s
                  </span>
                  <Square className="w-3 h-3 fill-current" />
                </>
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStream}
                title="Stop generating"
                aria-label="Stop generating"
                className="w-8 h-8 rounded-full bg-slate-950 dark:bg-white text-white dark:text-black flex items-center justify-center hover:opacity-85 transition-opacity cursor-pointer shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                title="Send message"
                aria-label="Send message"
                className="w-8 h-8 rounded-full bg-slate-950 dark:bg-white text-white dark:text-black flex items-center justify-center hover:opacity-85 disabled:opacity-25 disabled:cursor-not-allowed transition-opacity cursor-pointer shrink-0"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.25]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] text-center text-slate-400 dark:text-[#8E8E8E]">
        AizerStudio can make mistakes. Check important info.
      </p>
    </form>
  );

  return (
    <div
      className="flex-1 min-h-0 flex relative bg-white dark:bg-[#212121]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.ts,.tsx,.js,.jsx,.mjs,.json,.md,.txt,.css,.scss,.html,.svg,.yaml,.yml,.sql,.py,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Drag & Drop Attachment Overlay */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="absolute inset-0 z-30 bg-slate-100/90 dark:bg-[#212121]/90 backdrop-blur-[2px] border-2 border-dashed border-slate-400 dark:border-white/30 m-3 rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none"
          >
            <Upload className="w-7 h-7 text-slate-700 dark:text-white" />
            <div className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Drop images or files to attach
            </div>
            <div className="text-xs text-slate-600 dark:text-[#A3A3A3]">
              PNG, JPG, WebP, TypeScript, JSON, Markdown, CSS, and more
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main ChatGPT-style Conversation Area */}
      <div className="flex-1 min-w-0 flex flex-col relative">
        {/* Clean Minimal Chat Top Bar */}
        <div className="h-12 px-4 flex items-center justify-between gap-3 shrink-0 relative z-20">
          {/* Left: Model Selector Dropdown (ChatGPT style) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowModelMenu((s) => !s)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-sm font-semibold text-slate-800 dark:text-[#ECECEC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span>AizerStudio</span>
              <span className="font-normal text-slate-500 dark:text-[#9A9A9A] text-xs">
                {modelLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            <AnimatePresence>
              {showModelMenu && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.12 }}
                  className="absolute left-0 mt-1 w-64 rounded-2xl bg-white dark:bg-[#2F2F2F] border border-black/10 dark:border-white/10 shadow-xl p-1.5 z-40"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChangeModel('gemini-4-hydrogen');
                      setShowModelMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer ${
                      model === 'gemini-4-hydrogen'
                        ? 'bg-black/5 dark:bg-white/10'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Aizer Pro
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        Smartest for complex reasoning &amp; research
                      </div>
                    </div>
                    {model === 'gemini-4-hydrogen' && (
                      <Check className="w-4 h-4 text-slate-900 dark:text-white shrink-0" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeModel('gemini-3.5-flash-lite');
                      setShowModelMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer ${
                      model === 'gemini-3.5-flash-lite'
                        ? 'bg-black/5 dark:bg-white/10'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Aizer Fast
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        Quick everyday answers
                      </div>
                    </div>
                    {model === 'gemini-3.5-flash-lite' && (
                      <Check className="w-4 h-4 text-slate-900 dark:text-white shrink-0" />
                    )}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right: Compact Action Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  title="Export conversation (.md)"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-[#CDCDCD] hover:bg-black/5 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>

                <button
                  type="button"
                  onClick={onClearChat}
                  disabled={isStreaming}
                  title="Clear chat"
                  aria-label="Clear chat"
                  className="p-2 text-slate-500 dark:text-[#A3A3A3] hover:text-red-600 dark:hover:text-red-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onConvertToProject}
                  disabled={isConverting || isStreaming}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isConverting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Code2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isConverting ? 'Building...' : 'Build App'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setSourcesMsgId(null);
                setShowRunSettings((s) => !s);
              }}
              title="Customize persona & reasoning settings"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showRunSettings
                  ? 'bg-black/10 dark:bg-white/15 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-[#CDCDCD] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Customize</span>
            </button>
          </div>
        </div>

        {/* Scrollable Chat Stream */}
        {messages.length === 0 ? (
          <div className="flex-1 overflow-y-auto px-4 flex flex-col items-center justify-center">
            <div className="w-full max-w-[48rem] mx-auto py-8 space-y-7">
              <div className="text-center space-y-2.5">
                <div className="w-10 h-10 rounded-full border border-black/10 dark:border-white/15 flex items-center justify-center mx-auto">
                  <AizerEmblem size={18} />
                </div>
                <h2 className="text-2xl sm:text-[28px] font-display font-semibold tracking-tight text-slate-900 dark:text-white">
                  What can I help with?
                </h2>
              </div>

              {composerNode}

              <div className="flex flex-wrap items-center justify-center gap-2">
                {STARTER_CHAT_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      if (item.kind === 'image' || item.kind === 'video') {
                        setMediaMode(item.kind);
                        setInput(item.prompt);
                        requestAnimationFrame(() => textareaRef.current?.focus());
                      } else {
                        onSendMessage(item.prompt);
                      }
                    }}
                    disabled={isStreaming}
                    className="px-3.5 py-2 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#2A2A2A] hover:bg-black/[0.03] dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-[#DCDCDC] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6">
              <div className="max-w-[48rem] mx-auto space-y-7">
                {messages.map((msg) => {
                  const isLatestAssistant =
                    msg.role === 'assistant' &&
                    lastMessage?.id === msg.id &&
                    !msg.isStreaming &&
                    !isStreaming &&
                    !msg.error;

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    >
                      {msg.role === 'user' ? (
                        <div className="flex justify-end">
                          <div className="max-w-[82%] sm:max-w-[72%] space-y-2">
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="flex flex-wrap justify-end gap-2">
                                {msg.attachments.map((att) =>
                                  att.isImage && att.previewUrl ? (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() =>
                                        setLightboxImage({
                                          url: att.previewUrl!,
                                          name: att.name,
                                        })
                                      }
                                      className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/15 hover:opacity-90 transition-opacity cursor-pointer"
                                    >
                                      <img
                                        src={att.previewUrl}
                                        alt={att.name}
                                        className="h-28 w-auto max-w-[220px] object-cover"
                                      />
                                    </button>
                                  ) : (
                                    <div
                                      key={att.id}
                                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#F4F4F4] dark:bg-[#2F2F2F] border border-black/10 dark:border-white/10 text-xs text-slate-700 dark:text-[#ECECEC]"
                                    >
                                      <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                                      <span className="font-mono truncate max-w-[160px]">
                                        {att.name}
                                      </span>
                                      <span className="text-[11px] text-slate-400 tabular-nums">
                                        {formatFileSize(att.size)}
                                      </span>
                                    </div>
                                  ),
                                )}
                              </div>
                            )}

                            {msg.text && (
                              <div className="rounded-3xl bg-[#F4F4F4] dark:bg-[#2F2F2F] text-[#0D0D0D] dark:text-[#ECECEC] px-4.5 py-2.5 text-[15px] leading-[1.6] whitespace-pre-wrap">
                                {msg.text}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3.5">
                          <div className="w-7 h-7 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-[#212121] flex items-center justify-center shrink-0 mt-0.5">
                            <AizerEmblem size={14} />
                          </div>

                          <div className="flex-1 min-w-0 space-y-3">
                            {msg.error ? (
                              <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-[13.5px] text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                  <span>{msg.error}</span>
                                </div>
                                {lastMessage?.id === msg.id && !isStreaming && (
                                  <button
                                    type="button"
                                    onClick={onRegenerateLast}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors shrink-0 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Retry</span>
                                  </button>
                                )}
                              </div>
                            ) : msg.isStreaming && !msg.text ? (
                              msg.mediaStatus ? (
                                <div className="inline-flex items-center gap-2.5 py-2 px-3.5 rounded-2xl bg-[#F4F4F4] dark:bg-[#2A2A2A] border border-black/[0.06] dark:border-white/[0.08]">
                                  <Loader2 className="w-4 h-4 animate-spin text-[#0B57D0] dark:text-[#8AB4F8]" />
                                  <span className="text-xs font-medium text-slate-700 dark:text-[#E5E5E5]">
                                    {msg.mediaStatus}
                                  </span>
                                </div>
                              ) : msg.searchStatus ? (
                                <div className="inline-flex items-center gap-2.5 py-1.5 px-3 rounded-full bg-[#F4F4F4] dark:bg-[#2A2A2A] border border-black/[0.06] dark:border-white/[0.08]">
                                  <div className="flex items-center -space-x-1.5">
                                    {SEARCH_PLATFORMS.map((plat, idx) => (
                                      <motion.span
                                        key={plat}
                                        animate={
                                          prefersReducedMotion
                                            ? undefined
                                            : {
                                                opacity: [0.55, 1, 0.55],
                                                scale: [0.9, 1.1, 0.9],
                                              }
                                        }
                                        transition={{
                                          repeat: Infinity,
                                          duration: 1.4,
                                          delay: idx * 0.18,
                                          ease: 'easeInOut',
                                        }}
                                        className="inline-flex"
                                      >
                                        <SocialCircleBadge platform={plat} />
                                      </motion.span>
                                    ))}
                                  </div>
                                  <span className="text-xs font-medium text-slate-600 dark:text-[#CCCCCC]">
                                    {msg.searchStatus}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-[#A3A3A3] py-1">
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Thinking...</span>
                                </div>
                              )
                            ) : (
                              <>
                                {msg.generatedMedia && msg.generatedMedia.length > 0 && (
                                  <div className="space-y-3">
                                    {msg.generatedMedia.map((gm) =>
                                      gm.kind === 'image' ? (
                                        <div
                                          key={gm.id}
                                          className="inline-block max-w-md rounded-2xl overflow-hidden border border-black/10 dark:border-white/12 bg-[#F8F8F8] dark:bg-[#2A2A2A]"
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setLightboxImage({
                                                url: gm.url,
                                                name: gm.prompt || 'aizerstudio-image.png',
                                              })
                                            }
                                            className="block w-full cursor-pointer"
                                          >
                                            <img
                                              src={gm.url}
                                              alt={gm.prompt || 'Generated image'}
                                              className="w-full max-h-[420px] object-contain bg-black/5 dark:bg-black/30"
                                            />
                                          </button>
                                          <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-t border-black/5 dark:border-white/10">
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUseGeneratedImageInComposer(
                                                    gm.url,
                                                    gm.mimeType,
                                                    'image',
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-[#DCDCDC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                              >
                                                <Sparkles className="w-3 h-3" />
                                                <span>Edit</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUseGeneratedImageInComposer(
                                                    gm.url,
                                                    gm.mimeType,
                                                    'video',
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-[#DCDCDC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                              >
                                                <Film className="w-3 h-3" />
                                                <span>Animate</span>
                                              </button>
                                            </div>
                                            <a
                                              href={gm.url}
                                              download={`aizerstudio-image-${gm.id}.png`}
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-[#DCDCDC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                                            >
                                              <Download className="w-3 h-3" />
                                              <span>Save</span>
                                            </a>
                                          </div>
                                        </div>
                                      ) : (
                                        <div
                                          key={gm.id}
                                          className="max-w-lg rounded-2xl overflow-hidden border border-black/10 dark:border-white/12 bg-black"
                                        >
                                          <video
                                            src={gm.url}
                                            controls
                                            playsInline
                                            loop
                                            className="w-full max-h-[420px] bg-black"
                                          />
                                          <div className="px-3 py-2 bg-[#F8F8F8] dark:bg-[#2A2A2A] flex items-center justify-between gap-2 border-t border-black/5 dark:border-white/10">
                                            <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3] truncate">
                                              {gm.prompt || 'Generated video'}
                                            </span>
                                            <a
                                              href={gm.url}
                                              download={`aizerstudio-video-${gm.id}.mp4`}
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-[#DCDCDC] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
                                            >
                                              <Download className="w-3 h-3" />
                                              <span>Save MP4</span>
                                            </a>
                                          </div>
                                        </div>
                                      ),
                                    )}
                                  </div>
                                )}
                                {msg.text && <FormattedMessage text={msg.text} />}
                              </>
                            )}

                            {/* ChatGPT-style Clean Action Row with Collapsible Sources Tab */}
                            {!msg.isStreaming && !msg.error && msg.text && (
                              <div className="flex flex-wrap items-center gap-1 -ml-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg.id, msg.text)}
                                  title="Copy response"
                                  className="p-1.5 rounded-lg text-slate-500 dark:text-[#9A9A9A] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>

                                {ttsSupported && (
                                  <button
                                    type="button"
                                    onClick={() => toggleReadAloud(msg.id, msg.text)}
                                    title={speakingMsgId === msg.id ? 'Stop reading' : 'Read aloud'}
                                    className="p-1.5 rounded-lg text-slate-500 dark:text-[#9A9A9A] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                  >
                                    {speakingMsgId === msg.id ? (
                                      <VolumeX className="w-3.5 h-3.5" />
                                    ) : (
                                      <Volume2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}

                                {isLatestAssistant && (
                                  <button
                                    type="button"
                                    onClick={onRegenerateLast}
                                    title="Regenerate response"
                                    className="p-1.5 rounded-lg text-slate-500 dark:text-[#9A9A9A] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {msg.sources && msg.sources.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowRunSettings(false);
                                      setSourcesMsgId((prev) => (prev === msg.id ? null : msg.id));
                                    }}
                                    className={`ml-1 inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                                      sourcesMsgId === msg.id
                                        ? 'border-slate-900 dark:border-white bg-slate-900/5 dark:bg-white/10 text-slate-900 dark:text-white'
                                        : 'border-black/10 dark:border-white/12 bg-[#F8F8F8] dark:bg-[#2A2A2A] text-slate-700 dark:text-[#DCDCDC] hover:border-black/25 dark:hover:border-white/25'
                                    }`}
                                  >
                                    <span className="flex items-center -space-x-1.5">
                                      {Array.from(
                                        new Set(
                                          msg.sources.map((s) => s.platform || 'Web'),
                                        ),
                                      )
                                        .slice(0, 3)
                                        .map((plat) => (
                                          <SocialCircleBadge key={plat} platform={plat} />
                                        ))}
                                    </span>
                                    <span>Sources</span>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Contextual Follow-up Prompts */}
                            {isLatestAssistant && (
                              <div className="pt-1">
                                {msg.followUpSuggestions &&
                                msg.followUpSuggestions.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {msg.followUpSuggestions.map((sug) => (
                                      <button
                                        key={sug}
                                        type="button"
                                        onClick={() => onSendMessage(sug)}
                                        className="px-3 py-1.5 text-xs text-slate-700 dark:text-[#DCDCDC] bg-[#F8F8F8] dark:bg-[#2A2A2A] border border-black/10 dark:border-white/12 hover:border-black/25 dark:hover:border-white/30 rounded-full transition-colors cursor-pointer"
                                      >
                                        {sug}
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isRefreshingSuggestions}
                                    onClick={() => onRefreshChatSuggestions(msg.id)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-[#9A9A9A] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`w-3 h-3 ${isRefreshingSuggestions ? 'animate-spin' : ''}`}
                                    />
                                    <span>
                                      {isRefreshingSuggestions
                                        ? 'Suggesting follow-ups...'
                                        : 'Suggest follow-ups'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
                <div ref={feedEndRef} />
              </div>
            </div>

            {/* Bottom Floating ChatGPT Composer */}
            <div className="px-4 pb-3 pt-1 shrink-0 bg-gradient-to-t from-white via-white to-white/80 dark:from-[#212121] dark:via-[#212121] dark:to-[#212121]/80 relative z-10">
              {composerNode}
            </div>
          </>
        )}
      </div>

      {/* ChatGPT-style Slide-over Sources Tab Drawer */}
      <AnimatePresence initial={false}>
        {activeSourcesMsg && (
          <motion.aside
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-y-0 right-0 md:static w-80 shrink-0 flex flex-col border-l border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#171717] z-40 shadow-2xl md:shadow-none"
          >
            <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Sources
                </span>
                <span className="text-xs text-slate-500 dark:text-[#9A9A9A] tabular-nums">
                  {activeSourcesMsg.sources?.length ?? 0}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSourcesMsgId(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                aria-label="Close sources"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {activeSourcesMsg.sources?.map((src) => {
                let host = '';
                try {
                  host = new URL(src.uri).hostname.replace(/^www\./, '');
                } catch {
                  host = src.platform || 'web';
                }
                return (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#242424] hover:border-black/25 dark:hover:border-white/25 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <SocialCircleBadge platform={src.platform} size="md" />
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-[#ECECEC] truncate">
                          {src.platform || host}
                        </span>
                      </div>
                      <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                    <div className="text-xs font-medium text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {src.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9A9A9A] truncate">
                      {host}
                    </div>
                  </a>
                );
              })}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Collapsible Customize / Run Settings Drawer */}
      <AnimatePresence initial={false}>
        {showRunSettings && !activeSourcesMsg && (
          <motion.aside
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-y-0 right-0 md:static w-72 shrink-0 flex flex-col border-l border-black/10 dark:border-white/10 bg-[#FAFAFA] dark:bg-[#171717] p-4 space-y-5 overflow-y-auto z-40 shadow-2xl md:shadow-none"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Customize Chat
              </h3>
              <button
                type="button"
                onClick={() => setShowRunSettings(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#A3A3A3]">
                Reasoning Depth
              </label>
              <select
                value={thinkingLevel}
                onChange={(e) => onChangeThinkingLevel(e.target.value as ThinkingLevelOption)}
                disabled={model === 'gemini-3.5-flash-lite'}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#242424] border border-black/10 dark:border-white/10 rounded-xl text-slate-900 dark:text-white focus:outline-none disabled:opacity-50"
              >
                <option value="LOW">Low (Fastest)</option>
                <option value="MEDIUM">Medium (Balanced)</option>
                <option value="HIGH">High (Deepest)</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#242424]">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-800 dark:text-white">
                  Live Web &amp; Social Search
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#9A9A9A]">
                  Google, Reddit, X, YouTube &amp; more
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={webSearchEnabled}
                onClick={onToggleWebSearch}
                className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  webSearchEnabled
                    ? 'bg-slate-900 dark:bg-white'
                    : 'bg-slate-300 dark:bg-white/20'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white dark:bg-[#171717] transition-transform ${
                    webSearchEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#A3A3A3]">
                Assistant Persona
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PERSONA_PRESETS.map((preset) => {
                  const isActive = systemInstruction.trim() === preset.instruction;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => onChangeSystemInstruction(preset.instruction)}
                      className={`px-2.5 py-2 text-[11px] font-medium rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-black'
                          : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#242424] text-slate-700 dark:text-[#DCDCDC] hover:border-black/25 dark:hover:border-white/25'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 flex-1 flex flex-col">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#A3A3A3]">
                Custom Instructions
              </label>
              <textarea
                rows={6}
                value={systemInstruction}
                onChange={(e) => onChangeSystemInstruction(e.target.value)}
                placeholder="How should AizerStudio respond to you?"
                className="w-full flex-1 min-h-[120px] px-3 py-2 text-xs bg-white dark:bg-[#242424] border border-black/10 dark:border-white/10 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#757575] focus:outline-none resize-none leading-relaxed"
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Image Lightbox Modal */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[85vh] rounded-2xl overflow-hidden bg-white dark:bg-[#212121] border border-black/10 dark:border-white/15 shadow-2xl"
            >
              <div className="px-4 py-2.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-4">
                <span className="text-xs font-mono text-slate-700 dark:text-[#ECECEC] truncate">
                  {lightboxImage.name}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  aria-label="Close image preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
