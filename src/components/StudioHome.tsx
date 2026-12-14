import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Code2,
  FileCode2,
  FolderOpen,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import type {
  ChatAttachment,
  ModelId,
  Project,
  ThinkingLevelOption,
} from '../types/studio';
import { formatFileSize, readFilesAsAttachments } from '../utils/attachments';

interface StudioHomeProps {
  projects: Project[];
  model: ModelId;
  onChangeModel: (m: ModelId) => void;
  thinkingLevel: ThinkingLevelOption;
  onChangeThinkingLevel: (t: ThinkingLevelOption) => void;
  onStartNewProject: (prompt: string, attachments?: ChatAttachment[]) => Promise<void>;
  onStartNewChat: (prompt: string, attachments?: ChatAttachment[]) => Promise<void>;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  isStarting: boolean;
  startError: string | null;
}

interface PromptIdea {
  category: string;
  title: string;
  prompt: string;
}

const PROJECT_IDEA_BANK: PromptIdea[] = [
  {
    category: 'Productivity',
    title: 'Habit Streak Tracker',
    prompt: 'Build a personal habit tracker with daily check-ins, streak counters, weekly completion calendar, and local persistence.',
  },
  {
    category: 'Data & Finance',
    title: 'Client Invoice Studio',
    prompt: 'Create a client invoice builder with editable line items, automatic tax and discount math, client presets, and print view.',
  },
  {
    category: 'Interactive',
    title: 'Focus Pomodoro Deck',
    prompt: 'Build a clean Pomodoro focus workspace with customizable intervals, task queue, session log, and keyboard shortcuts.',
  },
  {
    category: 'Developer',
    title: 'JSON & Regex Bench',
    prompt: 'Build a split-pane JSON formatter and live regular expression tester with match highlighting and saved snippets.',
  },
  {
    category: 'Productivity',
    title: 'Markdown Notes Vault',
    prompt: 'Create a dual-pane markdown notes workspace with folders, instant full-text search, pinned notes, and export.',
  },
  {
    category: 'Data & Finance',
    title: 'Subscription Spend Ledger',
    prompt: 'Build a recurring subscription tracker showing monthly vs annual burn rate, renewal alerts, and category breakdown.',
  },
  {
    category: 'Interactive',
    title: 'Color Contrast & Scale Lab',
    prompt: 'Create an interactive UI palette builder that tests WCAG AA/AAA contrast ratios and exports Tailwind CSS variables.',
  },
  {
    category: 'Developer',
    title: 'API Payload Inspector',
    prompt: 'Build a clean API request builder and response viewer with header presets, query params editor, and request history.',
  },
];

const CHAT_IDEA_BANK: PromptIdea[] = [
  {
    category: 'Architecture',
    title: 'Multi-Step Onboarding State',
    prompt: 'Design a scalable multi-step onboarding flow in React with URL sync, validation, and resumable drafts.',
  },
  {
    category: 'Storage',
    title: 'localStorage vs IndexedDB',
    prompt: 'Compare localStorage, IndexedDB, and OPFS for offline-first web applications with practical sizing limits.',
  },
  {
    category: 'TypeScript',
    title: 'Debounced Search Hook',
    prompt: 'Write a reusable TypeScript useDebouncedSearch hook with AbortController cancellation and race-condition protection.',
  },
  {
    category: 'Performance',
    title: 'Virtualizing Large Tables',
    prompt: 'Explain how to render a 10,000-row interactive spreadsheet smoothly in React without frame drops.',
  },
  {
    category: 'Architecture',
    title: 'Undo & Redo Command Stack',
    prompt: 'Show a clean TypeScript state-history pattern for undo/redo checkpoints in a canvas editor.',
  },
  {
    category: 'UI Craft',
    title: 'Keyboard-First Navigation',
    prompt: 'Walk through building an accessible Cmd+K command palette with arrow navigation and focus trapping.',
  },
];

export default function StudioHome({
  projects,
  model,
  onChangeModel,
  thinkingLevel,
  onChangeThinkingLevel,
  onStartNewProject,
  onStartNewChat,
  onOpenProject,
  onDeleteProject,
  isStarting,
  startError,
}: StudioHomeProps) {
  const [launchMode, setLaunchMode] = useState<'project' | 'chat'>('project');
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [customProjectIdeas, setCustomProjectIdeas] = useState<PromptIdea[] | null>(null);
  const [customChatIdeas, setCustomChatIdeas] = useState<PromptIdea[] | null>(null);
  const [bankOffset, setBankOffset] = useState(0);
  const [isRefreshingIdeas, setIsRefreshingIdeas] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const voice = useVoiceDictation((transcript) => {
    setPromptInput((prev) => (prev ? `${prev.trimEnd()} ${transcript}` : transcript));
  });

  const handleFilesAdded = async (fileList: FileList | File[]) => {
    setAttachError(null);
    const remainingSlots = Math.max(0, 6 - attachments.length);
    if (remainingSlots === 0) {
      setAttachError('Maximum of 6 attachments per message.');
      return;
    }
    const { attachments: nextItems, errors } = await readFilesAsAttachments(
      Array.from(fileList).slice(0, remainingSlots),
    );
    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems].slice(0, 6));
    }
    if (errors.length > 0) {
      setAttachError(errors[0]);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      await handleFilesAdded(items);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      await handleFilesAdded(e.dataTransfer.files);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = promptInput.trim();
    if ((!trimmed && attachments.length === 0) || isStarting) return;
    const filesToSend = attachments.length > 0 ? [...attachments] : undefined;
    setPromptInput('');
    setAttachments([]);
    setAttachError(null);
    if (launchMode === 'project') {
      await onStartNewProject(trimmed, filesToSend);
    } else {
      await onStartNewChat(trimmed, filesToSend);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const sourceIdeas = useMemo(() => {
    if (launchMode === 'project') {
      if (customProjectIdeas && customProjectIdeas.length > 0) {
        return customProjectIdeas;
      }
      const rotated = [
        ...PROJECT_IDEA_BANK.slice(bankOffset % PROJECT_IDEA_BANK.length),
        ...PROJECT_IDEA_BANK.slice(0, bankOffset % PROJECT_IDEA_BANK.length),
      ];
      return rotated.slice(0, 6);
    }
    if (customChatIdeas && customChatIdeas.length > 0) {
      return customChatIdeas;
    }
    const rotated = [
      ...CHAT_IDEA_BANK.slice(bankOffset % CHAT_IDEA_BANK.length),
      ...CHAT_IDEA_BANK.slice(0, bankOffset % CHAT_IDEA_BANK.length),
    ];
    return rotated.slice(0, 6);
  }, [launchMode, customProjectIdeas, customChatIdeas, bankOffset]);

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(sourceIdeas.map((i) => i.category)));
    return ['All', ...uniq];
  }, [sourceIdeas]);

  const visibleIdeas = useMemo(() => {
    if (activeCategory === 'All') return sourceIdeas;
    const filtered = sourceIdeas.filter((i) => i.category === activeCategory);
    return filtered.length > 0 ? filtered : sourceIdeas;
  }, [sourceIdeas, activeCategory]);

  const handleRefreshIdeas = async () => {
    if (isRefreshingIdeas) return;
    setIsRefreshingIdeas(true);
    setActiveCategory('All');
    try {
      const res = await fetch('/api/studio/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: launchMode === 'project' ? 'home-project' : 'home-chat',
          model,
        }),
      });
      if (!res.ok) throw new Error('Refresh failed');
      const data = (await res.json()) as { items?: PromptIdea[] };
      if (Array.isArray(data.items) && data.items.length > 0) {
        if (launchMode === 'project') {
          setCustomProjectIdeas(data.items.slice(0, 6));
        } else {
          setCustomChatIdeas(data.items.slice(0, 6));
        }
        return;
      }
      throw new Error('No items returned');
    } catch {
      if (launchMode === 'project') {
        setCustomProjectIdeas(null);
      } else {
        setCustomChatIdeas(null);
      }
      setBankOffset((n) => n + 2);
    } finally {
      setIsRefreshingIdeas(false);
    }
  };

  const handleSwitchMode = (nextMode: 'project' | 'chat') => {
    setLaunchMode(nextMode);
    setActiveCategory('All');
  };

  return (
    <div className="flex-1 overflow-y-auto relative bg-[#F7F8FA] dark:bg-[#111214]">
      {/* Subtle architectural radial top wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(26,115,232,0.08),transparent)] dark:bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(168,199,250,0.09),transparent)]"
      />

      <div className="relative max-w-4xl mx-auto px-6 py-12 sm:py-16 space-y-12">
        {/* Centered AI Studio Launcher */}
        <section className="space-y-6">
          <div className="text-center space-y-2.5 max-w-2xl mx-auto">
            <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-[#9AA0A6]">
              AizerStudio
            </p>
            <h1 className="text-3xl sm:text-[38px] leading-[1.14] font-display font-semibold tracking-tight text-slate-900 dark:text-[#ECEEF1] text-balance">
              {launchMode === 'project'
                ? 'What do you want to build today?'
                : 'Start a focused engineering chat'}
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 dark:text-[#9AA0A6] leading-relaxed">
              Describe an app or attach a screenshot to stream live code and preview side-by-side, or switch to chat for architecture and debugging.
            </p>
          </div>

          {/* Centered Elevated Prompt Composer */}
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.ts,.tsx,.js,.jsx,.json,.md,.txt,.css,.html,.py,.sql,.svg,.csv,.yaml,.yml,.xml"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  handleFilesAdded(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-3xl bg-white dark:bg-[#1A1B1E] border transition-all p-4 sm:p-5 shadow-[0_8px_30px_rgb(15,23,42,0.05)] dark:shadow-[0_12px_36px_rgb(0,0,0,0.35)] ${
                isDragging
                  ? 'border-[#1A73E8] dark:border-[#A8C7FA] ring-2 ring-[#1A73E8]/20'
                  : 'border-slate-200/90 dark:border-[#2E3035] focus-within:border-[#1A73E8] dark:focus-within:border-[#A8C7FA]'
              }`}
            >
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pb-3 mb-2 border-b border-slate-100 dark:border-[#26282C]">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#2E3035] bg-slate-50 dark:bg-[#111214]"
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
                      <div className="min-w-0 max-w-[140px]">
                        <div className="text-[11px] font-medium text-slate-800 dark:text-[#ECEEF1] truncate">
                          {att.name}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-[#7E8288]">
                          {formatFileSize(att.size)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-[#ECEEF1] cursor-pointer"
                        aria-label={`Remove ${att.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <textarea
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={
                  launchMode === 'project'
                    ? 'Describe your app idea or drop a wireframe/screenshot (e.g., "Build a sprint planner with filters and persistence")...'
                    : 'Ask anything, drop files to review, or paste code...'
                }
                className="w-full bg-transparent text-[15px] text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#7E8288] focus:outline-none resize-none leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-1 border-t border-slate-100 dark:border-[#26282C]">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Integrated Mode Switcher */}
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-[#111214] border border-slate-200/80 dark:border-[#2E3035]">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('project')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        launchMode === 'project'
                          ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                          : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Build App</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('chat')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        launchMode === 'chat'
                          ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                          : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>
                  </div>

                  <select
                    value={model}
                    onChange={(e) => onChangeModel(e.target.value as ModelId)}
                    aria-label="Select model"
                    className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-[#222428] text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-xl focus:outline-none cursor-pointer"
                  >
                    <option value="gemini-4-hydrogen">Aizer Pro</option>
                    <option value="gemini-3.5-flash-lite">Aizer Fast</option>
                  </select>

                  {model === 'gemini-4-hydrogen' && (
                    <select
                      value={thinkingLevel}
                      onChange={(e) =>
                        onChangeThinkingLevel(e.target.value as ThinkingLevelOption)
                      }
                      aria-label="Reasoning level"
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-[#222428] text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-xl focus:outline-none cursor-pointer"
                    >
                      <option value="LOW">Low reasoning</option>
                      <option value="MEDIUM">Medium reasoning</option>
                      <option value="HIGH">High reasoning</option>
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={voice.toggleRecording}
                    disabled={isStarting || voice.status === 'transcribing'}
                    title={
                      voice.status === 'recording'
                        ? 'Stop recording'
                        : voice.status === 'transcribing'
                          ? 'Transcribing...'
                          : 'Voice input'
                    }
                    aria-label={voice.status === 'recording' ? 'Stop recording' : 'Voice input'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${
                      voice.status === 'recording'
                        ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/60'
                        : 'text-slate-600 dark:text-[#C4C7C5] bg-slate-100 dark:bg-[#222428] border-slate-200 dark:border-[#34373D] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
                    }`}
                  >
                    {voice.status === 'transcribing' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : voice.status === 'recording' ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    {voice.status === 'recording' && (
                      <span className="tabular-nums">{voice.elapsedSeconds}s</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isStarting}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-[#C4C7C5] bg-slate-100 dark:bg-[#222428] border border-slate-200 dark:border-[#34373D] hover:text-slate-900 dark:hover:text-[#ECEEF1] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    title="Attach images, screenshots, or code files"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Attach</span>
                  </button>
                  <span className="hidden md:inline text-[11px] text-slate-400 dark:text-[#7E8288]">
                    Ctrl/Cmd+K
                  </span>
                  <button
                    type="submit"
                    disabled={(!promptInput.trim() && attachments.length === 0) || isStarting}
                    aria-label={launchMode === 'project' ? 'Build project' : 'Start chat'}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] text-xs font-semibold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isStarting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Starting...</span>
                      </>
                    ) : (
                      <>
                        <span>{launchMode === 'project' ? 'Build' : 'Send'}</span>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {(attachError || startError || voice.error) && (
              <p className="text-xs text-red-600 dark:text-red-400 text-center">
                {voice.error || attachError || startError}
              </p>
            )}
          </form>
        </section>

        {/* AI Studio Style Prompt Suggestions Grid (Zero Templates) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCategory === cat
                      ? 'bg-slate-900 dark:bg-[#ECEEF1] text-white dark:text-[#111214]'
                      : 'text-slate-600 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1E2024]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRefreshIdeas}
              disabled={isRefreshingIdeas || isStarting}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-200/60 dark:hover:bg-[#1E2024] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingIdeas ? 'animate-spin' : ''}`} />
              <span>{isRefreshingIdeas ? 'Refreshing...' : 'Refresh ideas'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleIdeas.map((idea, index) => (
              <motion.div
                key={`${launchMode}-${idea.title}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.16,
                  delay: Math.min(index * 0.025, 0.12),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group rounded-2xl border border-slate-200/90 dark:border-[#2A2C31] bg-white dark:bg-[#1A1B1E] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA]/70 transition-all p-4 flex flex-col justify-between gap-3"
              >
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() =>
                    launchMode === 'project'
                      ? onStartNewProject(idea.prompt)
                      : onStartNewChat(idea.prompt)
                  }
                  className="text-left space-y-1.5 flex-1 cursor-pointer disabled:opacity-50"
                >
                  <div className="text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA]">
                    {idea.category}
                  </div>
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#ECEEF1] leading-snug">
                    {idea.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-[#9AA0A6] leading-relaxed line-clamp-2">
                    {idea.prompt}
                  </p>
                </button>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#26282C]">
                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={() => setPromptInput(idea.prompt)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit prompt</span>
                  </button>

                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={() =>
                      launchMode === 'project'
                        ? onStartNewProject(idea.prompt)
                        : onStartNewChat(idea.prompt)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1A73E8] dark:text-[#A8C7FA] group-hover:translate-x-0.5 transition-transform cursor-pointer"
                  >
                    <span>{launchMode === 'project' ? 'Build' : 'Ask'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Recent Projects & Chats */}
        {projects.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-[#C4C7C5]">
                Recent Workspace History
              </h2>
              <span className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
                {projects.length} saved
              </span>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-[#26282C] border border-slate-200/90 dark:border-[#2A2C31] rounded-2xl overflow-hidden bg-white dark:bg-[#1A1B1E]">
              {projects.slice(0, 6).map((proj) => {
                const isChat = proj.kind === 'chat';
                const doneCount = proj.tasks.filter((t) => t.status === 'done').length;
                return (
                  <div
                    key={proj.id}
                    className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#222428] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {isChat ? (
                        <MessageSquare className="w-4 h-4 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                      ) : (
                        <FolderOpen className="w-4 h-4 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-[#ECEEF1] truncate">
                          {proj.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
                          {isChat
                            ? `Chat · ${proj.chatHistory.length} messages`
                            : `App · ${proj.files.length} files · ${doneCount}/${proj.tasks.length} steps`}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1A73E8] dark:text-[#A8C7FA] hover:bg-blue-50 dark:hover:bg-[#A8C7FA]/10 rounded-md cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        className="p-1.5 rounded text-slate-400 dark:text-[#9AA0A6] hover:text-red-500 cursor-pointer"
                        aria-label={`Delete ${proj.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
