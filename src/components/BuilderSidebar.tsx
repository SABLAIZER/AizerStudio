import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  FileCode2,
  Lightbulb,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  SearchCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AuditReport,
  ChatAttachment,
  ChatMessage,
  ModelId,
  ProjectTask,
  ThinkingLevelOption,
  VirtualFile,
} from '../types/studio';
import { formatFileSize, readFilesAsAttachments } from '../utils/attachments';
import FormattedMessage from './FormattedMessage';

interface BuilderSidebarProps {
  activeSidebarMode: 'build' | 'complete';
  onChangeSidebarMode: (mode: 'build' | 'complete') => void;
  projectGoal: string;
  onUpdateGoal: (goal: string) => void;
  messages: ChatMessage[];
  tasks: ProjectTask[];
  onToggleTask: (id: string) => void;
  onAddTask: (title: string) => void;
  onDeleteTask: (id: string) => void;
  onSendPrompt: (prompt: string, attachments?: ChatAttachment[]) => void;
  onStopStream: () => void;
  isStreaming: boolean;
  activeWritingPath: string | null;
  model: ModelId;
  onChangeModel: (m: ModelId) => void;
  thinkingLevel: ThinkingLevelOption;
  onChangeThinkingLevel: (t: ThinkingLevelOption) => void;
  systemInstruction: string;
  onChangeSystemInstruction: (s: string) => void;
  runtimeErrors: string[];
  onOpenFileInCode: (path: string) => void;
  onRestoreCheckpoint: (files: VirtualFile[]) => void;
  prefillPrompt?: { id: number; text: string } | null;
  onRunAudit: () => Promise<void>;
  auditReport: AuditReport | null;
  isAuditing: boolean;
  auditError: string | null;
  onRefreshSuggestions: (msgId: string) => Promise<void>;
  isRefreshingSuggestions: boolean;
  onRetryLast: () => void;
}

const QUICK_SUGGESTIONS = [
  'Add search, filtering, and keyboard shortcuts',
  'Improve responsive mobile layout and spacing',
  'Add dark mode toggle with clean contrast',
  'Audit edge cases, empty states, and polish UI',
];

interface SlashCommand {
  cmd: string;
  label: string;
  prompt: string;
}

const SLASH_COMMANDS: SlashCommand[] = [
  {
    cmd: '/polish',
    label: 'Visual & typography polish pass',
    prompt:
      'Refine typography hierarchy, container spacing, hairline borders, and hover/focus states across the entire app while keeping all behavior intact.',
  },
  {
    cmd: '/mobile',
    label: 'Responsive mobile layout optimization',
    prompt:
      'Make every layout, toolbar, and control cleanly responsive on mobile screens (390px) with comfortable touch targets and zero horizontal overflow.',
  },
  {
    cmd: '/shortcuts',
    label: 'Add keyboard shortcuts & quick search',
    prompt:
      'Add intuitive keyboard shortcuts (such as / or Cmd+K to focus search and Escape to close modals) and display a clean shortcut hint.',
  },
  {
    cmd: '/persist',
    label: 'Add localStorage persistence & JSON export',
    prompt:
      'Ensure all user data persists reliably in localStorage with safe recovery, plus add a button to export/import JSON data.',
  },
  {
    cmd: '/states',
    label: 'Add empty, loading, and validation states',
    prompt:
      'Add clear empty-state guidance, inline form validation messages, and confirmation checks for destructive actions.',
  },
  {
    cmd: '/dark',
    label: 'Add cohesive light/dark theme toggle',
    prompt:
      'Add a working light and dark theme switcher with WCAG AA contrast across all backgrounds, borders, inputs, and buttons.',
  },
];

function AssistantTurnBlock({
  msg,
  isStreamingMsg,
  isLastMessage,
  activeWritingPath,
  liveTasks,
  onOpenFileInCode,
  onRestoreCheckpoint,
  onSendPrompt,
  onPrefillInput,
  onRunAudit,
  onRefreshSuggestions,
  isRefreshingSuggestions,
  isGlobalStreaming,
  onRetryLast,
}: {
  msg: ChatMessage;
  isStreamingMsg: boolean;
  isLastMessage: boolean;
  activeWritingPath: string | null;
  liveTasks: ProjectTask[];
  onOpenFileInCode: (path: string) => void;
  onRestoreCheckpoint: (files: VirtualFile[]) => void;
  onSendPrompt: (prompt: string, attachments?: ChatAttachment[]) => void;
  onPrefillInput: (text: string) => void;
  onRunAudit: () => Promise<void>;
  onRefreshSuggestions: (msgId: string) => Promise<void>;
  isRefreshingSuggestions: boolean;
  isGlobalStreaming: boolean;
  onRetryLast: () => void;
}) {
  const [cardExpanded, setCardExpanded] = useState(true);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const tasksToRender = isStreamingMsg
    ? liveTasks
    : msg.tasksSnapshot || [];
  const hasFileChanges = Boolean(msg.fileChanges && msg.fileChanges.length > 0);
  const hasTasks = tasksToRender.length > 0;
  const showWorkCard = isStreamingMsg || hasFileChanges || hasTasks || Boolean(msg.thinkingMs);

  const pendingTask = isLastMessage
    ? liveTasks.find((t) => t.status === 'pending') || null
    : null;

  const suggestions = msg.followUpSuggestions || [];

  const thoughtSeconds =
    typeof msg.thinkingMs === 'number' && msg.thinkingMs > 0
      ? `${(msg.thinkingMs / 1000).toFixed(1)}s`
      : null;

  const actionLabel = (action: string) => {
    if (action === 'created') return 'Created';
    if (action === 'deleted') return 'Removed';
    return 'Edited';
  };

  return (
    <div className="space-y-3">
      {showWorkCard && (
        <div className="rounded-xl border border-slate-200 dark:border-[#2E3035] bg-white dark:bg-[#1A1B1E] overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCardExpanded((s) => !s)}
              className="flex items-center gap-2 min-w-0 flex-1 text-left text-xs font-medium text-slate-800 dark:text-[#ECEEF1] hover:opacity-85 transition-opacity cursor-pointer"
            >
              {isStreamingMsg ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#81C995] shrink-0" />
              )}
              <span className="truncate">
                {isStreamingMsg
                  ? activeWritingPath
                    ? `Writing ${activeWritingPath}`
                    : thoughtSeconds
                      ? 'Building project updates...'
                      : 'Thinking...'
                  : hasFileChanges
                    ? `Applied ${msg.fileChanges?.length ?? 0} file change${
                        (msg.fileChanges?.length ?? 0) === 1 ? '' : 's'
                      }`
                    : 'Completed step'}
              </span>
              {thoughtSeconds && !isStreamingMsg && (
                <span className="text-[11px] font-normal text-slate-400 dark:text-[#9AA0A6] tabular-nums shrink-0">
                  · Thought {thoughtSeconds}
                </span>
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isStreamingMsg && msg.checkpointFiles && hasFileChanges && (
                confirmRestore ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (msg.checkpointFiles) {
                          onRestoreCheckpoint(msg.checkpointFiles);
                        }
                        setConfirmRestore(false);
                      }}
                      className="px-2 py-0.5 text-[11px] font-medium bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="px-1.5 py-0.5 text-[11px] text-slate-500 dark:text-[#9AA0A6] hover:text-slate-800 dark:hover:text-[#ECEEF1] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    title="Restore files to before this change"
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-100 dark:hover:bg-[#26282D] rounded transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => setCardExpanded((s) => !s)}
                aria-label={cardExpanded ? 'Collapse details' : 'Expand details'}
                className="p-0.5 text-slate-400 dark:text-[#9AA0A6] hover:text-slate-700 dark:hover:text-[#ECEEF1] cursor-pointer"
              >
                {cardExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {cardExpanded && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="px-3.5 pb-3 pt-2 border-t border-slate-100 dark:border-[#26282C] space-y-2.5"
              >
                {hasTasks && (
                  <div className="space-y-1">
                    {tasksToRender.map((task) => {
                      const isDone = task.status === 'done';
                      return (
                        <div
                          key={task.id}
                          className="flex items-start gap-2 text-xs py-0.5"
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#81C995] mt-0.5 shrink-0" />
                          ) : isStreamingMsg ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA] mt-0.5 shrink-0" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-slate-400 dark:text-[#5F6368] mt-0.5 shrink-0" />
                          )}
                          <span
                            className={`leading-snug ${
                              isDone
                                ? 'text-slate-600 dark:text-[#9AA0A6]'
                                : 'text-slate-800 dark:text-[#ECEEF1] font-medium'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(hasFileChanges || (isStreamingMsg && activeWritingPath)) && (
                  <div className="space-y-0.5 pt-1 border-t border-slate-100 dark:border-[#26282C]/80">
                    {msg.fileChanges?.map((change) => (
                      <button
                        key={`${change.action}:${change.path}`}
                        type="button"
                        onClick={() => {
                          if (change.action !== 'deleted') {
                            onOpenFileInCode(change.path);
                          }
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1 text-xs rounded-md hover:bg-slate-100 dark:hover:bg-[#26282D] text-slate-600 dark:text-[#C4C7C5] transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FileCode2 className="w-3.5 h-3.5 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
                          <span className="text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6] shrink-0">
                            {actionLabel(change.action)}
                          </span>
                          <span className="font-mono truncate text-slate-800 dark:text-[#ECEEF1]">
                            {change.path}
                          </span>
                        </span>
                        {typeof change.lineCount === 'number' && change.action !== 'deleted' && (
                          <span className="text-[11px] text-slate-400 dark:text-[#757575] tabular-nums shrink-0">
                            {change.lineCount}L
                          </span>
                        )}
                      </button>
                    ))}

                    {isStreamingMsg && activeWritingPath && (
                      <div className="flex items-center gap-2 px-2 py-1 text-xs text-[#1A73E8] dark:text-[#A8C7FA]">
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        <span className="text-[11px] font-medium shrink-0">Writing</span>
                        <span className="font-mono truncate">{activeWritingPath}</span>
                      </div>
                    )}
                  </div>
                )}

                {isStreamingMsg && !activeWritingPath && !hasFileChanges && !hasTasks && (
                  <div className="text-xs text-slate-500 dark:text-[#9AA0A6]">
                    Analyzing prompt and streaming project files...
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {msg.error ? (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{msg.error}</span>
          </div>
          {isLastMessage && !isStreamingMsg && !isGlobalStreaming && (
            <button
              type="button"
              onClick={onRetryLast}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      ) : (
        <FormattedMessage
          text={msg.text || (isStreamingMsg ? '' : 'Project updated.')}
        />
      )}

      {/* AI-Studio Style Contextual Follow-Up Suggestions after latest completed turn */}
      {isLastMessage && !isStreamingMsg && !isGlobalStreaming && !msg.error && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {pendingTask && (
              <button
                type="button"
                onClick={() =>
                  onSendPrompt(
                    `Implement this milestone completely and mark task "${pendingTask.id}" as done: ${pendingTask.title}`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 dark:bg-[#A8C7FA]/12 text-[#1A73E8] dark:text-[#A8C7FA] border border-blue-200/80 dark:border-[#A8C7FA]/30 rounded-lg hover:bg-blue-100/70 dark:hover:bg-[#A8C7FA]/20 transition-colors cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[260px]">
                  Next: {pendingTask.title}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onRunAudit()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-[#C4C7C5] bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] rounded-lg hover:bg-slate-50 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
            >
              <SearchCheck className="w-3.5 h-3.5" />
              <span>Audit & Polish</span>
            </button>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#9AA0A6]">
                Suggested next steps
              </span>
              <button
                type="button"
                disabled={isRefreshingSuggestions}
                onClick={() => onRefreshSuggestions(msg.id)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isRefreshingSuggestions ? 'animate-spin' : ''}`}
                />
                <span>{isRefreshingSuggestions ? 'Refreshing...' : 'More ideas'}</span>
              </button>
            </div>

            {suggestions.length > 0 ? (
              <div className="space-y-1.5">
                {suggestions.map((item) => (
                  <div
                    key={item}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 dark:border-[#2A2C31] bg-white dark:bg-[#1A1B1E] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA]/70 transition-colors px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => onSendPrompt(item)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left text-xs text-slate-700 dark:text-[#D5D8DD] hover:text-slate-900 dark:hover:text-[#ECEEF1] cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                      <span className="leading-snug">{item}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrefillInput(item)}
                      title="Edit suggestion in prompt box"
                      className="p-1 text-slate-400 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] rounded opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <button
                type="button"
                disabled={isRefreshingSuggestions}
                onClick={() => onRefreshSuggestions(msg.id)}
                className="w-full text-left px-3 py-2 rounded-xl border border-dashed border-slate-200 dark:border-[#2E3035] text-xs text-slate-500 dark:text-[#9AA0A6] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA] hover:text-slate-800 dark:hover:text-[#ECEEF1] transition-colors cursor-pointer"
              >
                {isRefreshingSuggestions
                  ? 'Generating tailored suggestions for this project...'
                  : 'Generate tailored next-step suggestions for this app'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BuilderSidebar({
  activeSidebarMode,
  onChangeSidebarMode,
  projectGoal,
  onUpdateGoal,
  messages,
  tasks,
  onToggleTask,
  onAddTask,
  onDeleteTask,
  onSendPrompt,
  onStopStream,
  isStreaming,
  activeWritingPath,
  model,
  onChangeModel,
  thinkingLevel,
  onChangeThinkingLevel,
  systemInstruction,
  onChangeSystemInstruction,
  runtimeErrors,
  onOpenFileInCode,
  onRestoreCheckpoint,
  prefillPrompt,
  onRunAudit,
  auditReport,
  isAuditing,
  auditError,
  onRefreshSuggestions,
  isRefreshingSuggestions,
  onRetryLast,
}: BuilderSidebarProps) {
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [showSlashPicker, setShowSlashPicker] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const feedEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming, activeWritingPath]);

  useEffect(() => {
    if (prefillPrompt?.text) {
      setPromptInput(prefillPrompt.text);
      onChangeSidebarMode('build');
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [prefillPrompt, onChangeSidebarMode]);

  const matchingSlashCommands = useMemo(() => {
    const trimmed = promptInput.trim().toLowerCase();
    if (trimmed.startsWith('/')) {
      return SLASH_COMMANDS.filter(
        (c) =>
          c.cmd.includes(trimmed) ||
          c.label.toLowerCase().includes(trimmed.slice(1)),
      );
    }
    return showSlashPicker ? SLASH_COMMANDS : [];
  }, [promptInput, showSlashPicker]);

  const completedCount = tasks.filter((t) => t.status === 'done').length;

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

  const handleSubmitPrompt = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = promptInput.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;
    const exactSlash = SLASH_COMMANDS.find(
      (c) => c.cmd === trimmed.toLowerCase(),
    );
    const payload = exactSlash ? exactSlash.prompt : trimmed;
    const filesToSend = attachments.length > 0 ? [...attachments] : undefined;
    setPromptInput('');
    setAttachments([]);
    setAttachError(null);
    setShowSlashPicker(false);
    onSendPrompt(payload, filesToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && showSlashPicker) {
      setShowSlashPicker(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitPrompt();
    }
  };

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    onAddTask(newTaskTitle.trim());
    setNewTaskTitle('');
  };

  const handleFixRuntimeErrors = () => {
    if (isStreaming || runtimeErrors.length === 0) return;
    const summary = runtimeErrors.slice(-3).join('\n');
    onSendPrompt(
      `Fix the following runtime error(s) in the preview and verify all imports and components work cleanly:\n\n${summary}`,
    );
  };

  const handlePrefillInput = (text: string) => {
    setPromptInput(text);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  return (
    <aside className="w-full lg:w-[420px] shrink-0 flex flex-col h-full bg-[#F7F8FA] dark:bg-[#111214]">
      {/* Subtle Mode Header */}
      <div className="px-4 pt-2 pb-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-[#1A1B1E] rounded-lg border border-slate-200/80 dark:border-[#2E3035]">
          <button
            type="button"
            onClick={() => onChangeSidebarMode('build')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSidebarMode === 'build'
                ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
            }`}
          >
            Chat
          </button>
          <button
            type="button"
            onClick={() => onChangeSidebarMode('complete')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeSidebarMode === 'complete'
                ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
            }`}
          >
            <span>Plan & Audit</span>
            <span className="tabular-nums text-[11px] text-slate-500 dark:text-[#9AA0A6]">
              {completedCount}/{tasks.length}
            </span>
          </button>
        </div>

        <span className="text-[11px] text-slate-500 dark:text-[#9AA0A6] tabular-nums">
          {model === 'gemini-4-hydrogen' ? 'Aizer Pro' : 'Aizer Fast'}
        </span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {activeSidebarMode === 'build' ? (
          <motion.div
            key="sidebar-build"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 min-h-0 flex flex-col"
          >
            {/* Conversation Stream */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-6">
              {messages.length === 0 ? (
                <div className="py-8 space-y-6">
                  <div className="space-y-2">
                    <h2 className="text-lg font-display font-semibold tracking-tight text-slate-900 dark:text-[#ECEEF1]">
                      Build anything with prompts
                    </h2>
                    <p className="text-[13px] text-slate-600 dark:text-[#9AA0A6] leading-relaxed">
                      Describe features, UI refinements, or fixes below. Changes stream straight into your files and render live on the right.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-[#9AA0A6]">
                      Try a quick refinement
                    </p>
                    <div className="space-y-2">
                      {QUICK_SUGGESTIONS.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => onSendPrompt(suggestion)}
                          disabled={isStreaming}
                          className="w-full text-left px-3.5 py-2.5 text-xs text-slate-700 dark:text-[#C4C7C5] bg-white dark:bg-[#1A1B1E] hover:bg-slate-100 dark:hover:bg-[#26282D] border border-slate-200 dark:border-[#2E3035] rounded-xl transition-colors cursor-pointer"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg, idx) => (
                  <div key={msg.id}>
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[90%] rounded-2xl bg-slate-200/80 dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] px-4 py-2.5 text-[13.5px] leading-relaxed space-y-2">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {msg.attachments.map((att) =>
                                att.isImage && att.previewUrl ? (
                                  <img
                                    key={att.id}
                                    src={att.previewUrl}
                                    alt={att.name}
                                    className="w-16 h-16 rounded-lg object-cover border border-slate-300/70 dark:border-[#3A3D44]"
                                  />
                                ) : (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/80 dark:bg-[#1A1B1E] border border-slate-300/70 dark:border-[#3A3D44] text-[11px]"
                                  >
                                    <FileCode2 className="w-3 h-3 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                                    <span className="truncate max-w-[120px]">{att.name}</span>
                                  </div>
                                ),
                              )}
                            </div>
                          )}
                          {msg.text && (
                            <div className="whitespace-pre-wrap">{msg.text}</div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <AssistantTurnBlock
                        msg={msg}
                        isStreamingMsg={Boolean(msg.isStreaming)}
                        isLastMessage={idx === messages.length - 1}
                        activeWritingPath={msg.isStreaming ? activeWritingPath : null}
                        liveTasks={tasks}
                        onOpenFileInCode={onOpenFileInCode}
                        onRestoreCheckpoint={onRestoreCheckpoint}
                        onSendPrompt={onSendPrompt}
                        onPrefillInput={handlePrefillInput}
                        onRunAudit={async () => {
                          onChangeSidebarMode('complete');
                          await onRunAudit();
                        }}
                        onRefreshSuggestions={onRefreshSuggestions}
                        isRefreshingSuggestions={isRefreshingSuggestions}
                        isGlobalStreaming={isStreaming}
                        onRetryLast={onRetryLast}
                      />
                    )}
                  </div>
                ))
              )}
              <div ref={feedEndRef} />
            </div>

            {/* Runtime Error Quick-Fix Banner */}
            <AnimatePresence initial={false}>
              {runtimeErrors.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="mx-4 mb-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                    <span className="text-xs text-red-700 dark:text-red-300 truncate">
                      {runtimeErrors[runtimeErrors.length - 1]}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleFixRuntimeErrors}
                    disabled={isStreaming}
                    className="px-2.5 py-1 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Fix Error
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Slash Commands & Quick Refinement Popover */}
            <AnimatePresence initial={false}>
              {matchingSlashCommands.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="mx-3 mb-2 rounded-xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#34373D] shadow-lg overflow-hidden"
                >
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-[#26282C] flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-[#9AA0A6]">
                      Studio Quick Actions
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSlashPicker(false)}
                      className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-[#ECEEF1] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="p-1 max-h-48 overflow-y-auto">
                    {matchingSlashCommands.map((item) => (
                      <button
                        key={item.cmd}
                        type="button"
                        onClick={() => {
                          setPromptInput(item.prompt);
                          setShowSlashPicker(false);
                          requestAnimationFrame(() => textareaRef.current?.focus());
                        }}
                        className="w-full px-2.5 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-[#26282D] flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <span className="font-mono text-[#1A73E8] dark:text-[#A8C7FA] shrink-0">
                          {item.cmd}
                        </span>
                        <span className="text-slate-600 dark:text-[#C4C7C5] truncate flex-1">
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* System Instructions Drawer */}
            <AnimatePresence initial={false}>
              {showInstructions && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="mx-3 mb-2 p-3 rounded-xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-[#ECEEF1]">
                      System Instructions
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowInstructions(false)}
                      className="text-[11px] text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={systemInstruction}
                    onChange={(e) => onChangeSystemInstruction(e.target.value)}
                    placeholder="Optional guidelines, coding conventions, or design constraints..."
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#757575] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] resize-none"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* AI Studio-Style Elevated Prompt Composer */}
            <form onSubmit={handleSubmitPrompt} className="p-3 pt-1 shrink-0 space-y-1.5">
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
              {attachError && (
                <div className="px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-[11px] text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                  <span>{attachError}</span>
                  <button
                    type="button"
                    onClick={() => setAttachError(null)}
                    className="cursor-pointer"
                    aria-label="Dismiss attachment error"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-2xl bg-white dark:bg-[#1A1B1E] border transition-colors p-3 shadow-xs ${
                  isDragging
                    ? 'border-[#1A73E8] dark:border-[#A8C7FA] ring-2 ring-[#1A73E8]/20'
                    : 'border-slate-200 dark:border-[#2E3035] focus-within:border-[#1A73E8] dark:focus-within:border-[#A8C7FA]'
                }`}
              >
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pb-2 mb-2 border-b border-slate-100 dark:border-[#26282C]">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-lg border border-slate-200 dark:border-[#2E3035] bg-slate-50 dark:bg-[#111214]"
                      >
                        {att.isImage && att.previewUrl ? (
                          <img
                            src={att.previewUrl}
                            alt={att.name}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                        ) : (
                          <FileCode2 className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                        )}
                        <div className="min-w-0 max-w-[110px]">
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
                            setAttachments((prev) =>
                              prev.filter((item) => item.id !== att.id),
                            )
                          }
                          className="p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-[#ECEEF1] cursor-pointer"
                          aria-label={`Remove ${att.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  rows={3}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  placeholder="Ask to build, drop screenshots/code, or type / for quick actions..."
                  className="w-full bg-transparent text-[13.5px] text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#7E8288] focus:outline-none resize-none leading-relaxed"
                />

                <div className="flex items-center justify-between gap-2 pt-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isStreaming}
                      title="Attach screenshots or code files"
                      className="p-1.5 rounded-lg text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-100 dark:hover:bg-[#26282D] hover:text-slate-900 dark:hover:text-[#ECEEF1] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                    </button>

                    <select
                      value={model}
                      onChange={(e) => onChangeModel(e.target.value as ModelId)}
                      aria-label="Select model"
                      className="px-2 py-1 text-[11px] font-medium bg-slate-100 dark:bg-[#222428] text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-lg focus:outline-none cursor-pointer"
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
                        className="px-2 py-1 text-[11px] font-medium bg-slate-100 dark:bg-[#222428] text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-lg focus:outline-none cursor-pointer"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowSlashPicker((s) => !s)}
                      title="Quick refinement prompts (/)"
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        showSlashPicker
                          ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                          : 'text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-100 dark:hover:bg-[#26282D]'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowInstructions((s) => !s)}
                      title="System instructions"
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        showInstructions || systemInstruction.trim()
                          ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                          : 'text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-100 dark:hover:bg-[#26282D]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopStream}
                      title="Stop generation"
                      className="w-8 h-8 rounded-full bg-slate-900 dark:bg-[#ECEEF1] text-white dark:text-[#111214] flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!promptInput.trim() && attachments.length === 0}
                      title="Send prompt"
                      className="w-8 h-8 rounded-full bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] flex items-center justify-center hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition-opacity cursor-pointer shrink-0"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>
          </motion.div>
        ) : (
          /* Plan & Audit Panel */
          <motion.div
            key="sidebar-complete"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 overflow-y-auto px-4 py-3 space-y-6"
          >
            <section className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#ECEEF1]">
                Project Goal
              </label>
              <textarea
                rows={2}
                value={projectGoal}
                onChange={(e) => onUpdateGoal(e.target.value)}
                placeholder="Define what 'done' looks like for this project..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] rounded-xl text-slate-900 dark:text-[#ECEEF1] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] resize-none leading-relaxed"
              />
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-[#ECEEF1]">
                  Milestone Checklist
                </h3>
                <span className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
                  {completedCount} of {tasks.length} complete
                </span>
              </div>

              <form onSubmit={handleAddTaskSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add milestone step..."
                  className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA]"
                />
                <button
                  type="submit"
                  disabled={!newTaskTitle.trim()}
                  className="p-1.5 rounded-lg bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] disabled:opacity-40 cursor-pointer"
                  aria-label="Add milestone"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#9AA0A6] py-3">
                  No milestones yet. Add one above or run a completion audit.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-[#26282C] border border-slate-200 dark:border-[#2E3035] rounded-xl overflow-hidden bg-white dark:bg-[#1A1B1E]">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className="px-3 py-2.5 flex items-start justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        className="flex items-start gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            task.status === 'done'
                              ? 'bg-emerald-600 dark:bg-[#81C995] border-emerald-600 dark:border-[#81C995] text-white dark:text-[#0D3018]'
                              : 'border-slate-300 dark:border-[#5F6368]'
                          }`}
                        >
                          {task.status === 'done' && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          className={`text-xs leading-relaxed ${
                            task.status === 'done'
                              ? 'line-through text-slate-400 dark:text-[#757575]'
                              : 'text-slate-800 dark:text-[#ECEEF1]'
                          }`}
                        >
                          {task.title}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {task.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isStreaming}
                            onClick={() => {
                              onChangeSidebarMode('build');
                              onSendPrompt(
                                `Implement this milestone completely and mark task "${task.id}" as done: ${task.title}`,
                              );
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA] hover:bg-blue-50 dark:hover:bg-[#A8C7FA]/15 rounded transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Build Step
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          className="p-1 text-slate-400 dark:text-[#9AA0A6] hover:text-red-500 cursor-pointer"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#2E3035]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-[#ECEEF1]">
                    Completion Audit
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6]">
                    Inspect files for missing handlers, edge cases, and polish.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRunAudit}
                  disabled={isAuditing || isStreaming}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-lg hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuditing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <SearchCheck className="w-3.5 h-3.5" />
                  )}
                  <span>{isAuditing ? 'Auditing...' : 'Run Audit'}</span>
                </button>
              </div>

              {auditError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {auditError}
                </div>
              )}

              {auditReport && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-[#2E3035] bg-white dark:bg-[#1A1B1E] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {auditReport.isReadyToShip ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#81C995]" />
                          <span className="text-emerald-700 dark:text-[#81C995]">
                            Ready to Export
                          </span>
                        </>
                      ) : (
                        <>
                          <Wrench className="w-4 h-4 text-amber-600 dark:text-[#FDD663]" />
                          <span className="text-amber-700 dark:text-[#FDD663]">
                            Action Items Found
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#C4C7C5] leading-relaxed">
                      {auditReport.summary}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {auditReport.findings.map((finding, index) => {
                      const isComplete = finding.status.toLowerCase() === 'complete';
                      return (
                        <div
                          key={`${finding.area}-${index}`}
                          className="p-3 rounded-xl border border-slate-200 dark:border-[#2E3035] bg-white dark:bg-[#1A1B1E] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-[#ECEEF1]">
                              {finding.area}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                isComplete
                                  ? 'text-emerald-600 dark:text-[#81C995]'
                                  : 'text-amber-600 dark:text-[#FDD663]'
                              }`}
                            >
                              {isComplete ? 'Complete' : 'Needs Work'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-[#9AA0A6] leading-relaxed">
                            {finding.detail}
                          </p>
                          {!isComplete && finding.fixPrompt && (
                            <button
                              type="button"
                              disabled={isStreaming}
                              onClick={() => {
                                onChangeSidebarMode('build');
                                onSendPrompt(finding.fixPrompt);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1A73E8] dark:text-[#A8C7FA] border border-blue-200 dark:border-[#A8C7FA]/30 rounded-lg hover:bg-blue-50 dark:hover:bg-[#A8C7FA]/10 transition-colors cursor-pointer"
                            >
                              <Wrench className="w-3 h-3" />
                              Apply Fix
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
