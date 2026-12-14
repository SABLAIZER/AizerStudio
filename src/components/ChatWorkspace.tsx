import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ChatAttachment,
  ChatMessage,
  ModelId,
  ThinkingLevelOption,
} from '../types/studio';
import { formatFileSize, readFilesAsAttachments } from '../utils/attachments';
import FormattedMessage from './FormattedMessage';

interface ChatWorkspaceProps {
  chatTitle: string;
  messages: ChatMessage[];
  model: ModelId;
  onChangeModel: (m: ModelId) => void;
  thinkingLevel: ThinkingLevelOption;
  onChangeThinkingLevel: (t: ThinkingLevelOption) => void;
  systemInstruction: string;
  onChangeSystemInstruction: (s: string) => void;
  onSendMessage: (text: string, attachments?: ChatAttachment[]) => void;
  onRegenerateLast: () => void;
  onClearChat: () => void;
  onStopStream: () => void;
  isStreaming: boolean;
  onConvertToProject: () => Promise<void>;
  isConverting: boolean;
  onRefreshChatSuggestions: (msgId: string) => Promise<void>;
  isRefreshingSuggestions: boolean;
}

const STARTER_CHAT_PROMPTS = [
  {
    kicker: 'Architecture',
    title: 'Offline-First Sync Strategy',
    prompt: 'Design a resilient offline-first sync strategy for a React app with conflict resolution.',
  },
  {
    kicker: 'TypeScript',
    title: 'Upload Workflow State Machine',
    prompt: 'Write a clean TypeScript state machine for a resumable multi-file upload workflow.',
  },
  {
    kicker: 'Performance',
    title: 'React 19 Rendering Traps',
    prompt: 'Review common React 19 performance traps and show concrete ways to avoid unnecessary re-renders.',
  },
  {
    kicker: 'UI Craft',
    title: 'Multi-Pane Studio Layouts',
    prompt: 'Compare CSS Grid vs Flexbox for complex resizable multi-pane developer workspace layouts.',
  },
];

const CHAT_QUICK_ACTIONS = [
  {
    label: 'Review attached code for bugs',
    prompt: 'Review the attached code thoroughly for edge cases, race conditions, and potential bugs, and propose clean fixes.',
  },
  {
    label: 'Explain step-by-step simply',
    prompt: 'Explain this clearly step-by-step with a concrete example and key takeaways.',
  },
  {
    label: 'Convert design / screenshot to React',
    prompt: 'Analyze the attached UI screenshot and describe the exact component structure and Tailwind CSS classes needed to build it.',
  },
  {
    label: 'Write clean TypeScript unit tests',
    prompt: 'Write thorough unit tests covering happy paths, boundary cases, and error handling.',
  },
];

const PERSONA_PRESETS = [
  {
    name: 'Senior Engineer',
    instruction: '',
  },
  {
    name: 'Systems Architect',
    instruction:
      'Focus on system architecture, data modeling, trade-offs, scalability, and clean diagrams using concise structured prose.',
  },
  {
    name: 'UI/UX Critic',
    instruction:
      'Evaluate layouts for typography hierarchy, WCAG contrast, spacing rhythm, responsiveness, and actionable Tailwind refinements.',
  },
  {
    name: 'Debug Hunter',
    instruction:
      'Isolate root causes quickly, point out exact edge cases, and provide minimal verified patches rather than vague guesses.',
  },
];

function AizerEmblem({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-[#1A73E8] dark:text-[#A8C7FA] shrink-0"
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

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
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
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showRunSettings, setShowRunSettings] = useState(true);
  const [showPromptMenu, setShowPromptMenu] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [isListening, setIsListening] = useState(false);

  const feedEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    setAttachError(null);
    const { attachments: parsed, errors } = await readFilesAsAttachments(fileList);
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
    setInput('');
    setAttachments([]);
    setAttachError(null);
    setShowPromptMenu(false);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    onSendMessage(outgoingText, outgoingAttachments);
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

  const toggleVoiceInput = () => {
    if (!speechSupported) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i][0]?.transcript;
        if (res) parts.push(res.trim());
      }
      if (parts.length > 0) {
        setInput((prev) => (prev ? `${prev} ${parts[parts.length - 1]}` : parts[parts.length - 1]));
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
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

  return (
    <div
      className="flex-1 min-h-0 flex relative bg-[#F7F8FA] dark:bg-[#111214]"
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
            className="absolute inset-0 z-30 bg-blue-50/90 dark:bg-[#141C2B]/90 backdrop-blur-[2px] border-2 border-dashed border-[#1A73E8] dark:border-[#A8C7FA] m-3 rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none"
          >
            <Upload className="w-7 h-7 text-[#1A73E8] dark:text-[#A8C7FA]" />
            <div className="text-sm font-display font-semibold text-slate-900 dark:text-[#ECEEF1]">
              Drop images or code files to attach
            </div>
            <div className="text-xs text-slate-600 dark:text-[#9AA0A6]">
              Supports PNG, JPG, WebP, TypeScript, JSON, Markdown, CSS, and more
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Center Chat Playground */}
      <div className="flex-1 min-w-0 flex flex-col relative">
        {/* Subtle atmospheric top wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-11 h-56 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(26,115,232,0.06),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(168,199,250,0.07),transparent)]"
        />

        {/* Chat Toolbar */}
        <div className="h-11 px-4 border-b border-slate-200/80 dark:border-[#26282C] bg-white/70 dark:bg-[#151619]/80 backdrop-blur-xs flex items-center justify-between gap-4 shrink-0 relative z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs font-semibold text-slate-800 dark:text-[#ECEEF1] truncate">
              AizerStudio Chat
            </span>
            <span className="text-slate-300 dark:text-[#444746]">·</span>
            <span className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums shrink-0">
              {messages.length} message{messages.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  title="Export conversation as Markdown"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#2E3035] rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E2024] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .md</span>
                </button>

                <button
                  type="button"
                  onClick={onClearChat}
                  disabled={isStreaming}
                  title="Clear chat history"
                  className="p-1.5 text-slate-500 dark:text-[#9AA0A6] hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1E2024] rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                  aria-label="Clear chat history"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onConvertToProject}
                  disabled={isConverting || isStreaming}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isConverting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Code2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isConverting ? 'Creating...' : 'Build App from Chat'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowRunSettings((s) => !s)}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showRunSettings
                  ? 'border-[#1A73E8]/40 dark:border-[#A8C7FA]/40 bg-blue-50/80 dark:bg-[#A8C7FA]/10 text-[#1A73E8] dark:text-[#A8C7FA]'
                  : 'border-slate-200 dark:border-[#2E3035] text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#1A1B1E]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6 relative z-10">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.length === 0 ? (
              <div className="py-8 sm:py-12 space-y-8">
                <div className="text-center space-y-3 max-w-xl mx-auto">
                  <div className="w-11 h-11 rounded-2xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] shadow-xs flex items-center justify-center mx-auto">
                    <AizerEmblem size={22} />
                  </div>
                  <h2 className="text-2xl font-display font-semibold tracking-tight text-slate-900 dark:text-[#ECEEF1] text-balance">
                    Ask, architect, or inspect anything
                  </h2>
                  <p className="text-xs sm:text-[13.5px] text-slate-600 dark:text-[#9AA0A6] leading-relaxed">
                    Attach screenshots, paste code snippets, or use voice input. Convert any thread into a live React app in one click.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_CHAT_PROMPTS.map((item, idx) => (
                    <motion.button
                      key={item.title}
                      type="button"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.16,
                        delay: idx * 0.03,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      onClick={() => onSendMessage(item.prompt)}
                      disabled={isStreaming}
                      className="group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#2A2C31] bg-white dark:bg-[#1A1B1E] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA]/70 transition-all space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA]">
                          {item.kicker}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1A73E8] dark:group-hover:text-[#A8C7FA] group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <div className="text-sm font-display font-semibold text-slate-900 dark:text-[#ECEEF1]">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-[#9AA0A6] leading-relaxed line-clamp-2">
                        {item.prompt}
                      </p>
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isLatestAssistant =
                  msg.role === 'assistant' &&
                  lastMessage?.id === msg.id &&
                  !msg.isStreaming &&
                  !isStreaming &&
                  !msg.error;

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] space-y-2">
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
                                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#34373D] bg-white dark:bg-[#1A1B1E] hover:opacity-90 transition-opacity cursor-pointer"
                                  >
                                    <img
                                      src={att.previewUrl}
                                      alt={att.name}
                                      className="h-24 w-auto max-w-[200px] object-cover"
                                    />
                                  </button>
                                ) : (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] text-xs text-slate-700 dark:text-[#D5D8DD]"
                                  >
                                    <FileCode2 className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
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
                            <div className="rounded-2xl bg-[#1A73E8] dark:bg-[#23324D] text-white dark:text-[#ECEEF1] px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap shadow-xs">
                              {msg.text}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-lg bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] flex items-center justify-center shrink-0 mt-0.5">
                          <AizerEmblem size={15} />
                        </div>

                        <div className="flex-1 min-w-0 space-y-3">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#9AA0A6]">
                            <span className="font-semibold text-slate-800 dark:text-[#ECEEF1]">
                              AizerStudio
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          {msg.error ? (
                            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{msg.error}</span>
                            </div>
                          ) : msg.isStreaming && !msg.text ? (
                            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#9AA0A6]">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA]" />
                              <span>Thinking...</span>
                            </div>
                          ) : (
                            <FormattedMessage text={msg.text} />
                          )}

                          {/* Response Actions Bar */}
                          {!msg.isStreaming && !msg.error && msg.text && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg.id, msg.text)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-200/60 dark:hover:bg-[#1E2024] rounded-md transition-colors cursor-pointer"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600 dark:text-[#81C995]" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>

                              {isLatestAssistant && (
                                <button
                                  type="button"
                                  onClick={onRegenerateLast}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-200/60 dark:hover:bg-[#1E2024] rounded-md transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Regenerate</span>
                                </button>
                              )}
                            </div>
                          )}

                          {isLatestAssistant && (
                            <div className="pt-1 space-y-2">
                              {msg.followUpSuggestions &&
                              msg.followUpSuggestions.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  {msg.followUpSuggestions.map((sug) => (
                                    <button
                                      key={sug}
                                      type="button"
                                      onClick={() => onSendMessage(sug)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 dark:text-[#D5D8DD] bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA] rounded-xl transition-colors cursor-pointer"
                                    >
                                      <ArrowRight className="w-3 h-3 text-[#1A73E8] dark:text-[#A8C7FA]" />
                                      <span>{sug}</span>
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isRefreshingSuggestions}
                                  onClick={() => onRefreshChatSuggestions(msg.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] border border-slate-200/80 dark:border-[#2E3035] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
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
              })
            )}
            <div ref={feedEndRef} />
          </div>
        </div>

        {/* Bottom Elevated Composer with Attachments, Voice, & Quick Actions */}
        <div className="p-4 pt-2 shrink-0 relative z-10">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-2">
            {/* Quick Prompt Tools Popover */}
            <AnimatePresence initial={false}>
              {showPromptMenu && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#34373D] shadow-lg overflow-hidden"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100 dark:border-[#26282C] flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-[#9AA0A6]">
                      Quick Prompt Inserts
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPromptMenu(false)}
                      className="text-[11px] text-slate-400 hover:text-slate-800 dark:hover:text-[#ECEEF1] cursor-pointer"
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
                        className="text-left px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-[#D5D8DD] hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {attachError && (
              <div className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span>{attachError}</span>
                <button
                  type="button"
                  onClick={() => setAttachError(null)}
                  className="text-[11px] underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] focus-within:border-[#1A73E8] dark:focus-within:border-[#A8C7FA] transition-all p-3 shadow-[0_6px_24px_rgb(15,23,42,0.04)] dark:shadow-[0_10px_28px_rgb(0,0,0,0.3)]">
              {/* Staged Attachment Previews */}
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pb-2.5 mb-2 border-b border-slate-100 dark:border-[#26282C]">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="group relative flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#34373D] bg-slate-50 dark:bg-[#111214] px-2.5 py-1.5 text-xs"
                    >
                      {att.isImage && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-7 h-7 rounded-md object-cover shrink-0"
                        />
                      ) : (
                        <FileCode2 className="w-4 h-4 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-slate-800 dark:text-[#ECEEF1] truncate max-w-[140px]">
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
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder="Ask anything, paste a screenshot, or attach code files..."
                className="w-full bg-transparent text-[13.5px] text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#7E8288] focus:outline-none resize-none leading-relaxed"
              />

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#26282C]/80">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach image or code file"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Attach</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach screenshot or image"
                    className="sm:hidden p-1.5 rounded-lg text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
                    aria-label="Attach image"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                  </button>

                  {speechSupported && (
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      title={isListening ? 'Stop voice input' : 'Voice dictation'}
                      className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isListening
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#26282D]'
                      }`}
                    >
                      {isListening ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {isListening ? 'Listening' : 'Voice'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowPromptMenu((s) => !s)}
                    title="Quick prompt templates"
                    className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      showPromptMenu
                        ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                        : 'text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#26282D]'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Prompts</span>
                  </button>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="hidden md:inline text-[11px] text-slate-400 dark:text-[#7E8288] tabular-nums">
                    {model === 'gemini-4-hydrogen' ? 'Hydrogen Flash' : 'Flash Lite'}
                    {input.length > 0 ? ` · ${input.length} chars` : ''}
                  </span>

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopStream}
                      title="Stop generation"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900 dark:bg-[#ECEEF1] text-white dark:text-[#111214] text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!canSend}
                      title="Send message"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] text-xs font-semibold hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed transition-opacity cursor-pointer shrink-0"
                    >
                      <span>Send</span>
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Right Run Settings & Persona Sidebar */}
      <AnimatePresence initial={false}>
        {showRunSettings && (
          <motion.aside
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="hidden md:flex w-72 shrink-0 flex-col border-l border-slate-200/80 dark:border-[#26282C] bg-white dark:bg-[#1A1B1E] p-4 space-y-5 overflow-y-auto"
          >
            <h3 className="text-xs font-semibold text-slate-800 dark:text-[#ECEEF1]">
              Run Settings
            </h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6]">
                Model
              </label>
              <select
                value={model}
                onChange={(e) => onChangeModel(e.target.value as ModelId)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA]"
              >
                <option value="gemini-4-hydrogen">Hydrogen Flash</option>
                <option value="gemini-3.5-flash-lite">Flash Lite (Fast)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6]">
                Thinking Level
              </label>
              <select
                value={thinkingLevel}
                onChange={(e) => onChangeThinkingLevel(e.target.value as ThinkingLevelOption)}
                disabled={model === 'gemini-3.5-flash-lite'}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] disabled:opacity-50"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6]">
                Assistant Focus
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PERSONA_PRESETS.map((preset) => {
                  const isActive = systemInstruction.trim() === preset.instruction;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => onChangeSystemInstruction(preset.instruction)}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#1A73E8] dark:border-[#A8C7FA] bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                          : 'border-slate-200 dark:border-[#2E3035] bg-slate-50 dark:bg-[#111214] text-slate-700 dark:text-[#C4C7C5] hover:border-slate-300 dark:hover:border-[#40444C]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 flex-1 flex flex-col">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6]">
                System Instructions
              </label>
              <textarea
                rows={6}
                value={systemInstruction}
                onChange={(e) => onChangeSystemInstruction(e.target.value)}
                placeholder="Guide tone, output format, or coding style..."
                className="w-full flex-1 min-h-[120px] px-3 py-2 text-xs bg-slate-50 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#757575] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] resize-none leading-relaxed"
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
              className="relative max-w-4xl max-h-[85vh] rounded-2xl overflow-hidden bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#34373D] shadow-2xl"
            >
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#26282C] flex items-center justify-between gap-4">
                <span className="text-xs font-mono text-slate-700 dark:text-[#ECEEF1] truncate">
                  {lightboxImage.name}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-[#ECEEF1] cursor-pointer"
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
