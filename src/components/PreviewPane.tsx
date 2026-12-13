import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Code2,
  Columns2,
  Crosshair,
  Eye,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Palette,
  Play,
  RotateCw,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  ConsoleEntry,
  ProjectTask,
  VirtualFile,
  WorkspaceViewMode,
} from '../types/studio';

export interface SelectedElementInfo {
  tag: string;
  text: string;
  classes: string;
  id: string;
  ariaLabel: string;
}

interface PreviewPaneProps {
  files: VirtualFile[];
  workspaceView: WorkspaceViewMode;
  onChangeWorkspaceView: (view: WorkspaceViewMode) => void;
  consoleEntries: ConsoleEntry[];
  onAddConsoleEntry: (entry: Omit<ConsoleEntry, 'id'>) => void;
  onClearConsole: () => void;
  onFixError: (errorMessage: string) => void;
  tasks: ProjectTask[];
  isStreaming: boolean;
  activePrompt: string | null;
  activeWritingPath: string | null;
  onRunNextStep: (task: ProjectTask) => void;
  onRunAllRemaining: (pending: ProjectTask[]) => void;
  onOpenChecklist: () => void;
  onSelectElement: (info: SelectedElementInfo) => void;
  onApplyStylePreset: (stylePrompt: string) => void;
  refreshNonce?: number;
}

type ViewportSize = 'desktop' | 'tablet' | 'mobile';

interface StylePreset {
  id: string;
  name: string;
  description: string;
  swatches: [string, string, string];
  instruction: string;
}

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'editorial',
    name: 'Editorial Daylight',
    description: 'Warm alabaster canvas, crisp hairline dividers, serif headings',
    swatches: ['#FAF8F5', '#18181B', '#C2410C'],
    instruction:
      'Restyle the application with an Editorial Daylight aesthetic: warm off-white #FAF8F5 surface, crisp 1px neutral borders, deep charcoal #18181B typography, and refined burnt-orange #C2410C primary actions.',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Precision',
    description: 'Deep graphite surfaces, subtle hairline borders, cobalt blue accent',
    swatches: ['#111214', '#1A1B1E', '#8AB4F8'],
    instruction:
      'Restyle the application in an Obsidian Precision dark theme: deep graphite #111214 background, elevated #1A1B1E containers with 1px #2A2C31 borders, crisp #ECEEF1 text, and #8AB4F8 accents.',
  },
  {
    id: 'cobalt',
    name: 'Cobalt Workbench',
    description: 'Cool slate workspace, structured panels, high-contrast royal blue',
    swatches: ['#F8FAFC', '#0F172A', '#2563EB'],
    instruction:
      'Restyle the application with a Cobalt Workbench palette: clean #F8FAFC canvas, crisp white surfaces, #0F172A ink, tabular numeric alignment, and #2563EB interactive controls.',
  },
  {
    id: 'botanical',
    name: 'Botanical Paper',
    description: 'Soft sage neutral wash, calm forest green accents, airy spacing',
    swatches: ['#F4F6F4', '#1B2E24', '#15803D'],
    instruction:
      'Restyle the application with a Botanical Paper aesthetic: soft sage-tinted paper #F4F6F4 background, white cards with subtle borders, deep forest ink #1B2E24, and #15803D primary buttons.',
  },
];

export default function PreviewPane({
  files,
  workspaceView,
  onChangeWorkspaceView,
  consoleEntries,
  onAddConsoleEntry,
  onClearConsole,
  onFixError,
  tasks,
  isStreaming,
  activePrompt,
  activeWritingPath,
  onRunNextStep,
  onRunAllRemaining,
  onOpenChecklist,
  onSelectElement,
  onApplyStylePreset,
  refreshNonce = 0,
}: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [showConsole, setShowConsole] = useState(false);
  const [showStepsOverlay, setShowStepsOverlay] = useState(false);
  const [showStyleStudio, setShowStyleStudio] = useState(false);
  const [styleDensity, setStyleDensity] = useState<'compact' | 'balanced' | 'airy'>('balanced');
  const [inspectActive, setInspectActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iframeMounted, setIframeMounted] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const pushFilesToIframe = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'render-project', files }, '*');
  }, [files]);

  const syncInspectToIframe = useCallback((enabled: boolean) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'set-inspect-mode', enabled }, '*');
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.source !== 'buildstudio-preview') {
        return;
      }
      if (data.type === 'mounted') {
        setIframeMounted(true);
        pushFilesToIframe();
      } else if (data.type === 'console') {
        onAddConsoleEntry({
          level: data.level === 'error' || data.level === 'warn' ? data.level : 'log',
          text: String(data.text || ''),
          timestamp: Number(data.timestamp) || Date.now(),
        });
      } else if (data.type === 'runtime-error') {
        onAddConsoleEntry({
          level: 'error',
          text: String(data.message || 'Unknown runtime error'),
          timestamp: Date.now(),
        });
      } else if (data.type === 'element-selected') {
        setInspectActive(false);
        onSelectElement({
          tag: String(data.tag || 'element'),
          text: String(data.text || ''),
          classes: String(data.classes || ''),
          id: String(data.id || ''),
          ariaLabel: String(data.ariaLabel || ''),
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [pushFilesToIframe, onAddConsoleEntry, onSelectElement]);

  useEffect(() => {
    if (!iframeMounted) return;
    const timer = window.setTimeout(() => {
      pushFilesToIframe();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [files, iframeMounted, pushFilesToIframe]);

  useEffect(() => {
    if (!iframeMounted) return;
    syncInspectToIframe(inspectActive);
  }, [inspectActive, iframeMounted, syncInspectToIframe]);

  const prevRefreshNonceRef = useRef(refreshNonce);
  useEffect(() => {
    if (refreshNonce !== prevRefreshNonceRef.current) {
      prevRefreshNonceRef.current = refreshNonce;
      setInspectActive(false);
      setIframeMounted(false);
      setReloadNonce((n) => n + 1);
    }
  }, [refreshNonce]);

  const handleHardRefresh = () => {
    setInspectActive(false);
    setIframeMounted(false);
    onClearConsole();
    setReloadNonce((n) => n + 1);
  };

  const errorEntries = consoleEntries.filter((e) => e.level === 'error');
  const latestError = errorEntries[errorEntries.length - 1];

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === 'done'),
    [tasks],
  );
  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status === 'pending'),
    [tasks],
  );
  const nextTask = pendingTasks[0] || null;

  const isStarterBuildOverlay = useMemo(() => {
    if (!isStreaming) return false;
    return (
      files.length === 1 &&
      files[0].path === 'src/App.tsx' &&
      files[0].content.includes('Building project...')
    );
  }, [files, isStreaming]);

  const frameWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full border-x border-slate-200 dark:border-[#2C2E33] shadow-sm'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full border-x border-slate-200 dark:border-[#2C2E33] shadow-sm'
        : 'w-full';

  return (
    <div
      className={`flex flex-col flex-1 min-h-0 bg-[#F1F3F5] dark:bg-[#151619] ${
        isFullscreen ? 'fixed inset-0 z-50' : 'relative'
      }`}
    >
      {/* Framed Canvas Top Bar */}
      <div className="h-11 px-3 bg-white dark:bg-[#1A1B1E] border-b border-slate-200 dark:border-[#2C2E33] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#111214] rounded-lg border border-slate-200/80 dark:border-[#2E3035]">
            <button
              type="button"
              onClick={() => onChangeWorkspaceView('preview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'preview'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeWorkspaceView('split')}
              className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'split'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeWorkspaceView('code')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'code'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-600 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code</span>
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#111214] rounded-lg border border-slate-200/80 dark:border-[#2E3035]">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="Desktop viewport"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'desktop'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="Tablet viewport (768px)"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'tablet'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="Mobile viewport (390px)"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'mobile'
                  ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                  : 'text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Unique Feature: Click-to-Target Element Inspector */}
          <button
            type="button"
            disabled={isStreaming || isStarterBuildOverlay}
            onClick={() => {
              setShowStyleStudio(false);
              setInspectActive((v) => !v);
            }}
            title="Click an element in preview to target it in your next prompt"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              inspectActive
                ? 'border-[#1A73E8] dark:border-[#A8C7FA] bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                : 'border-slate-200 dark:border-[#34373D] text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-50 dark:hover:bg-[#26282D]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{inspectActive ? 'Inspecting' : 'Inspect'}</span>
          </button>

          {/* Unique Feature: Design Direction / Style Studio */}
          <button
            type="button"
            disabled={isStreaming || isStarterBuildOverlay}
            onClick={() => {
              setInspectActive(false);
              setShowStepsOverlay(false);
              setShowStyleStudio((s) => !s);
            }}
            title="Apply a curated visual design direction"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              showStyleStudio
                ? 'border-[#1A73E8] dark:border-[#A8C7FA] bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                : 'border-slate-200 dark:border-[#34373D] text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-50 dark:hover:bg-[#26282D]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Style</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowStyleStudio(false);
              setShowStepsOverlay((s) => !s);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isStreaming
                ? 'border-[#1A73E8]/40 dark:border-[#A8C7FA]/40 bg-blue-50 dark:bg-[#A8C7FA]/10 text-[#1A73E8] dark:text-[#A8C7FA]'
                : showStepsOverlay
                  ? 'border-slate-300 dark:border-[#444746] bg-slate-100 dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1]'
                  : 'border-slate-200 dark:border-[#34373D] text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-50 dark:hover:bg-[#26282D]'
            }`}
          >
            {isStreaming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ListChecks className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Steps</span>
            <span className="tabular-nums text-[11px] opacity-80">
              {completedTasks.length}/{tasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowConsole((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              errorEntries.length > 0
                ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                : showConsole
                  ? 'border-slate-300 dark:border-[#444746] bg-slate-100 dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1]'
                  : 'border-slate-200 dark:border-[#34373D] text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-50 dark:hover:bg-[#26282D]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Console</span>
            {consoleEntries.length > 0 && (
              <span className="tabular-nums text-[11px]">
                ({errorEntries.length > 0 ? `${errorEntries.length} err` : consoleEntries.length})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleHardRefresh}
            title="Reload preview"
            className="p-1.5 rounded-lg text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            className="p-1.5 rounded-lg text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Inspect Mode Guidance Strip */}
      <AnimatePresence initial={false}>
        {inspectActive && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="px-3 py-1.5 bg-blue-50 dark:bg-[#192335] border-b border-blue-200 dark:border-[#2B436E] flex items-center justify-between gap-2 text-xs text-[#1A73E8] dark:text-[#A8C7FA] shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Click any element in the live preview to prefill an edit prompt targeting it.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInspectActive(false)}
              className="px-2 py-0.5 text-[11px] font-medium hover:underline cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live "What the AI Does Next" Strip */}
      {(isStreaming || nextTask) && (
        <div className="px-3 py-2 bg-slate-50 dark:bg-[#151619] border-b border-slate-200 dark:border-[#26282C] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowStepsOverlay((s) => !s)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
          >
            {isStreaming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
            )}
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <span className="font-medium text-slate-500 dark:text-[#9AA0A6] shrink-0">
                {isStreaming ? 'AI Running:' : 'AI Next:'}
              </span>
              <span className="text-slate-900 dark:text-[#ECEEF1] font-medium truncate">
                {isStreaming
                  ? activeWritingPath
                    ? `Writing ${activeWritingPath}`
                    : activePrompt || 'Generating updates...'
                  : nextTask?.title}
              </span>
            </div>
            {showStepsOverlay ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
            )}
          </button>

          {!isStreaming && nextTask && (
            <div className="flex items-center gap-1.5 shrink-0">
              {pendingTasks.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRunAllRemaining(pendingTasks)}
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-md hover:bg-slate-100 dark:hover:bg-[#26282D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Finish All ({pendingTasks.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onRunNextStep(nextTask)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-md hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Run Next</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sandboxed Preview Iframe + Overlays */}
      <div className="flex-1 min-h-0 flex justify-center overflow-hidden relative">
        <iframe
          key={reloadNonce}
          ref={iframeRef}
          src="/preview.html"
          title="Live Application Preview"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
          className={`h-full bg-white transition-[width] duration-150 ${frameWidthClass}`}
        />

        {/* Initial Live Build Progress Overlay */}
        <AnimatePresence>
          {isStarterBuildOverlay && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-10 bg-[#F7F8FA] dark:bg-[#111214] flex items-center justify-center p-6"
            >
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] p-6 space-y-5 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-display font-semibold text-slate-900 dark:text-[#ECEEF1]">
                      {activeWritingPath
                        ? `Writing ${activeWritingPath}`
                        : 'Building your application...'}
                    </div>
                    {activePrompt && (
                      <div className="text-xs text-slate-500 dark:text-[#9AA0A6] truncate">
                        {activePrompt}
                      </div>
                    )}
                  </div>
                </div>

                {tasks.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#26282C]">
                    {tasks.map((task) => {
                      const isDone = task.status === 'done';
                      return (
                        <div key={task.id} className="flex items-start gap-2.5 text-xs">
                          {isDone ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#81C995] mt-0.5 shrink-0" />
                          ) : (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1A73E8] dark:text-[#A8C7FA] mt-0.5 shrink-0" />
                          )}
                          <span
                            className={
                              isDone
                                ? 'text-slate-600 dark:text-[#9AA0A6]'
                                : 'text-slate-900 dark:text-[#ECEEF1] font-medium'
                            }
                          >
                            {task.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Style Studio Popover */}
        <AnimatePresence>
          {showStyleStudio && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="absolute top-3 right-3 z-20 w-80 max-w-[calc(100%-24px)] rounded-xl bg-white/95 dark:bg-[#1A1B1E]/95 backdrop-blur-sm border border-slate-200 dark:border-[#34373D] shadow-lg overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-[#26282C] flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#ECEEF1]">
                    Style Studio
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9AA0A6]">
                    Restyle your app with one click
                  </div>
                </div>
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035]">
                  {(['compact', 'balanced', 'airy'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setStyleDensity(d)}
                      className={`px-1.5 py-0.5 text-[10px] font-medium rounded capitalize cursor-pointer ${
                        styleDensity === d
                          ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                          : 'text-slate-500 dark:text-[#9AA0A6]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2 space-y-1.5 max-h-80 overflow-y-auto">
                {STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => {
                      setShowStyleStudio(false);
                      onApplyStylePreset(
                        `${preset.instruction} Use ${styleDensity} layout spacing and padding across all components while preserving every existing feature and handler.`,
                      );
                    }}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-200/80 dark:border-[#2A2C31] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA]/70 bg-white dark:bg-[#151619] transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-[#ECEEF1]">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9AA0A6] leading-snug">
                        {preset.description}
                      </div>
                    </div>
                    <div className="flex items-center -space-x-1 shrink-0">
                      {preset.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Collapsible AI Build Roadmap Overlay inside Preview */}
        <AnimatePresence>
          {showStepsOverlay && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="absolute top-3 right-3 z-20 w-80 max-w-[calc(100%-24px)] rounded-xl bg-white/95 dark:bg-[#1A1B1E]/95 backdrop-blur-sm border border-slate-200 dark:border-[#34373D] shadow-lg overflow-hidden"
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-[#26282C] flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#ECEEF1]">
                    AI Build Queue
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9AA0A6] tabular-nums">
                    {completedTasks.length} of {tasks.length} steps complete
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowStepsOverlay(false);
                    onOpenChecklist();
                  }}
                  className="text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA] hover:underline cursor-pointer"
                >
                  Edit Plan
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto p-2 space-y-1">
                {isStreaming && (
                  <div className="px-2.5 py-2 rounded-lg bg-blue-50 dark:bg-[#A8C7FA]/10 border border-blue-200/70 dark:border-[#A8C7FA]/25 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#1A73E8] dark:text-[#A8C7FA]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span className="truncate">
                        {activeWritingPath
                          ? `Writing ${activeWritingPath}`
                          : 'Executing current prompt'}
                      </span>
                    </div>
                    {activePrompt && (
                      <p className="text-[11px] text-slate-600 dark:text-[#C4C7C5] line-clamp-2 pl-5">
                        {activePrompt}
                      </p>
                    )}
                  </div>
                )}

                {tasks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#9AA0A6] px-2 py-4 text-center">
                    No steps queued yet. Add milestones in Plan & Audit or prompt the AI.
                  </p>
                ) : (
                  tasks.map((task) => {
                    const isDone = task.status === 'done';
                    const isNext = !isDone && nextTask?.id === task.id;
                    return (
                      <div
                        key={task.id}
                        className={`px-2.5 py-2 rounded-lg flex items-start justify-between gap-2 ${
                          isNext
                            ? 'bg-slate-100 dark:bg-[#26282D]'
                            : 'hover:bg-slate-50 dark:hover:bg-[#222428]'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {isDone ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#81C995] mt-0.5 shrink-0" />
                          ) : (
                            <Circle
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                isNext
                                  ? 'text-[#1A73E8] dark:text-[#A8C7FA]'
                                  : 'text-slate-400 dark:text-[#5F6368]'
                              }`}
                            />
                          )}
                          <span
                            className={`text-xs leading-snug ${
                              isDone
                                ? 'line-through text-slate-400 dark:text-[#757575]'
                                : 'text-slate-800 dark:text-[#ECEEF1]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>

                        {!isDone && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowStepsOverlay(false);
                              onRunNextStep(task);
                            }}
                            title="Tell AI to build this step now"
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA] hover:bg-blue-50 dark:hover:bg-[#A8C7FA]/15 rounded shrink-0 cursor-pointer"
                          >
                            <span>Run</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Console & Runtime Error Inspector Drawer */}
      <AnimatePresence>
        {showConsole && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="h-48 border-t border-slate-200 dark:border-[#2C2E33] bg-white dark:bg-[#1A1B1E] flex flex-col shrink-0"
          >
            <div className="px-3 py-1.5 border-b border-slate-100 dark:border-[#26282C] flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-[#ECEEF1]">
                Runtime Console
              </span>
              <div className="flex items-center gap-2">
                {latestError && (
                  <button
                    type="button"
                    onClick={() => onFixError(latestError.text)}
                    className="px-2.5 py-0.5 text-[11px] font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-md hover:opacity-90 cursor-pointer"
                  >
                    Fix Latest Error
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearConsole}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#9AA0A6] hover:text-slate-900 dark:hover:text-[#ECEEF1] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 font-mono text-xs space-y-1">
              {consoleEntries.length === 0 ? (
                <p className="text-slate-400 dark:text-[#757575] py-4 text-center font-sans">
                  Console output and runtime errors from your preview will appear here.
                </p>
              ) : (
                consoleEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`px-2 py-1 rounded flex items-start justify-between gap-3 ${
                      entry.level === 'error'
                        ? 'bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300'
                        : entry.level === 'warn'
                          ? 'bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300'
                          : 'text-slate-700 dark:text-[#C4C7C5]'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {entry.level === 'error' && (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span className="break-all whitespace-pre-wrap">{entry.text}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 dark:text-[#757575] tabular-nums shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
