import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  ChevronDown,
  Command,
  Download,
  FileText,
  FolderKanban,
  Home,
  ListChecks,
  MessageSquare,
  Moon,
  Plus,
  Sun,
} from 'lucide-react';
import BuilderSidebar from './components/BuilderSidebar';
import ChatWorkspace from './components/ChatWorkspace';
import CodePane from './components/CodePane';
import CommandPaletteModal from './components/CommandPaletteModal';
import PreviewPane, { type SelectedElementInfo } from './components/PreviewPane';
import ProjectLibraryModal from './components/ProjectLibraryModal';
import StudioHome from './components/StudioHome';
import type {
  AuditReport,
  ChatAttachment,
  ChatMessage,
  ConsoleEntry,
  GeneratedMedia,
  GroundingSource,
  ModelId,
  Project,
  ThinkingLevelOption,
  VirtualFile,
  WorkspaceViewMode,
} from './types/studio';
import { exportProjectAsHtml, exportProjectAsZip } from './utils/exportProject';
import { applyParsedFiles, parseBuilderStream } from './utils/streamParser';

const PROJECTS_STORAGE_KEY = 'buildstudio_projects_v1';
const ACTIVE_PROJECT_KEY = 'buildstudio_active_project_v1';
const THEME_STORAGE_KEY = 'buildstudio_theme_v1';

const EMPTY_STARTER_FILES: VirtualFile[] = [
  {
    path: 'src/App.tsx',
    content: `import React from 'react';

export default function App() {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center p-6">
      <p className="text-sm text-slate-500">Building project...</p>
    </div>
  );
}
`,
  },
];

function loadInitialProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

function stripHeavyAttachments(list: Project[]): Project[] {
  return list.map((p) => ({
    ...p,
    chatHistory: p.chatHistory.map((m) => {
      const hasAtt = Boolean(m.attachments && m.attachments.length > 0);
      const hasDataMedia = Boolean(
        m.generatedMedia?.some((gm) => gm.url.startsWith('data:')),
      );
      if (!hasAtt && !hasDataMedia) return m;
      return {
        ...m,
        attachments: hasAtt
          ? m.attachments!.map((att) => ({
              ...att,
              data: '',
              previewUrl: undefined,
            }))
          : m.attachments,
        generatedMedia: hasDataMedia
          ? m.generatedMedia!.filter((gm) => !gm.url.startsWith('data:'))
          : m.generatedMedia,
      };
    }),
  }));
}

function detectRequestedMediaMode(prompt: string): 'image' | 'video' | null {
  const clean = prompt.trim();
  if (!clean || clean.length > 350) return null;
  if (/\b(in react|in css|in html|in python|in javascript|in typescript|code|component|function|api|script|tutorial|how do i|how to)\b/i.test(clean)) {
    return null;
  }
  if (
    /^(generate|create|make|render|produce|animate)\s+(me\s+)?(an?|the)?\s*(short\s+)?(cinematic\s+|realistic\s+|3d\s+|cartoon\s+|anime\s+)?(video|clip|animation|movie)\b/i.test(
      clean,
    ) ||
    /^animate\s+(this|the)\s+(image|photo|picture)\b/i.test(clean)
  ) {
    return 'video';
  }
  if (
    /^(generate|create|make|draw|paint|sketch|render|design)\s+(me\s+)?(an?|the)?\s*(new\s+)?(realistic\s+|cinematic\s+|3d\s+|cartoon\s+|anime\s+|high[- ]res\s+|4k\s+|2k\s+)?(image|picture|photo|illustration|artwork|logo|poster|portrait|wallpaper)\b/i.test(
      clean,
    )
  ) {
    return 'image';
  }
  return null;
}

function persistProjectsSafely(list: Project[]) {
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    try {
      const slim = stripHeavyAttachments(list);
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      try {
        const recentSlim = stripHeavyAttachments(list.slice(0, 12));
        localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(recentSlim));
      } catch {
        // Ignore if storage is completely disabled
      }
    }
  }
}

function isTransientNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('load failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('err_network')
  );
}

async function diagnoseNetworkFailure(): Promise<string> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (res.status === 404) {
      return 'API endpoint not found (404). Redeploy the latest code with the /api folder and set GEMINI_API_KEY in Vercel Environment Variables.';
    }
    if (!res.ok) {
      return `Server returned HTTP ${res.status} on /api/health. Check your deployment logs and GEMINI_API_KEY setting.`;
    }
    const data = (await res.json()) as { configured?: boolean };
    if (data && data.configured === false) {
      return 'GEMINI_API_KEY is not set on the server. Add GEMINI_API_KEY in your environment settings and redeploy.';
    }
    return 'Connection dropped before the AI finished responding. Please check your connection and try again.';
  } catch {
    return 'Could not connect to the AI server. Check your internet connection or redeploy the latest app with the /api backend.';
  }
}

function StudioMark() {
  return (
    <svg
      width="18"
      height="18"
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

export default function App() {
  const [projects, setProjects] = useState<Project[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_PROJECT_KEY);
      if (saved) return saved;
    } catch {
      // Ignore
    }
    return '';
  });

  const activeProject = useMemo<Project | null>(() => {
    return projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  }, [projects, activeProjectId]);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  const [screenMode, setScreenMode] = useState<'home' | 'workspace'>('home');
  const [activeSidebarMode, setActiveSidebarMode] = useState<'build' | 'complete'>('build');
  const [workspaceView, setWorkspaceView] = useState<WorkspaceViewMode>('preview');
  const [mobilePanel, setMobilePanel] = useState<'builder' | 'workspace'>('builder');
  const [activeFilePath, setActiveFilePath] = useState<string>('src/App.tsx');
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const [model, setModel] = useState<ModelId>('gemini-3.5-flash-lite');
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevelOption>('LOW');
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isRefreshingSuggestions, setIsRefreshingSuggestions] = useState(false);
  const [activePrompt, setActivePrompt] = useState<string | null>(null);
  const [activeWritingPath, setActiveWritingPath] = useState<string | null>(null);
  const [activeWritingFile, setActiveWritingFile] = useState<VirtualFile | null>(null);
  const [previewRefreshNonce, setPreviewRefreshNonce] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [prefillPrompt, setPrefillPrompt] = useState<{
    id: number;
    text: string;
  } | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [isDark]);

  // Global Cmd/Ctrl + K command palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Persist projects and active ID safely (stripping heavy blobs if quota is tight)
  useEffect(() => {
    persistProjectsSafely(projects);
    try {
      if (activeProject) {
        localStorage.setItem(ACTIVE_PROJECT_KEY, activeProject.id);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [projects, activeProject]);

  // Keep activeFilePath valid when switching projects
  useEffect(() => {
    if (!activeProject) return;
    const exists = activeProject.files.some((f) => f.path === activeFilePath);
    if (!exists && activeProject.files.length > 0) {
      const preferred =
        activeProject.files.find((f) => f.path === 'src/App.tsx') ||
        activeProject.files[0];
      setActiveFilePath(preferred.path);
    }
    setAuditReport(null);
    setAuditError(null);
    setConsoleEntries([]);
    setShowExportMenu(false);
  }, [activeProject?.id]);

  const updateActiveProject = useCallback(
    (updater: (proj: Project) => Project) => {
      if (!activeProject) return;
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProject.id ? updater(p) : p)),
      );
    },
    [activeProject],
  );

  const handleAddConsoleEntry = useCallback((entry: Omit<ConsoleEntry, 'id'>) => {
    setConsoleEntries((prev) => {
      const next = [
        ...prev,
        {
          ...entry,
          id: `${entry.timestamp}_${Math.random().toString(36).slice(2, 7)}`,
        },
      ];
      return next.slice(-80);
    });
  }, []);

  const handleClearConsole = useCallback(() => {
    setConsoleEntries([]);
  }, []);

  const runtimeErrors = useMemo(
    () => consoleEntries.filter((e) => e.level === 'error').map((e) => e.text),
    [consoleEntries],
  );

  const handleSendPrompt = useCallback(
    async (
      promptText: string,
      overrideProject?: Project,
      attachments?: ChatAttachment[],
    ) => {
      const targetProject = overrideProject || activeProject;
      if (!targetProject || isStreaming) return;

      const userMsg: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        text: promptText,
        timestamp: Date.now(),
        attachments: attachments && attachments.length > 0 ? attachments : undefined,
      };

      const assistantMsgId = `msg_${Date.now()}_a`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        timestamp: Date.now(),
        isStreaming: true,
      };

      const projectId = targetProject.id;
      const snapshotFiles = targetProject.files.map((f) => ({ ...f }));
      const snapshotTasks = targetProject.tasks;
      const snapshotHistory = targetProject.chatHistory;
      const isInitialStarter =
        snapshotFiles.length === 1 &&
        snapshotFiles[0].path === 'src/App.tsx' &&
        snapshotFiles[0].content.includes('Building project...');
      const requestStartedAt = Date.now();
      let measuredThinkingMs: number | undefined;

      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                updatedAt: Date.now(),
                chatHistory: [...p.chatHistory, userMsg, assistantPlaceholder],
              }
            : p,
        ),
      );

      setIsStreaming(true);
      setActivePrompt(
        promptText ||
          (attachments && attachments.length > 0
            ? `Building from ${attachments.map((a) => a.name).join(', ')}`
            : ''),
      );
      setActiveWritingPath(null);
      setActiveWritingFile(null);
      const controller = new AbortController();
      abortRef.current = controller;

      let rawBuffer = '';
      let appliedCount = 0;
      let latestFiles = snapshotFiles;

      try {
        const serializedAttachments = attachments?.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          isImage: a.isImage,
          data: a.data,
        }));

        const runBuildStream = async () => {
          const response = await fetch('/api/studio/build', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              prompt: promptText,
              attachments: serializedAttachments,
              projectName: targetProject.name,
              projectGoal: targetProject.goal,
              files: snapshotFiles,
              chatHistory: snapshotHistory.map((m) => ({ role: m.role, text: m.text })),
              tasks: snapshotTasks,
              model,
              thinkingLevel,
              systemInstruction: targetProject.systemInstruction,
            }),
          });

          if (!response.ok || !response.body) {
            if (response.status === 404) {
              throw new Error(
                'API route not found (404). Redeploy the latest code with the /api folder to Vercel and set GEMINI_API_KEY in Vercel Environment Variables.',
              );
            }
            throw new Error(`Build request failed (${response.status})`);
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            sseBuffer += decoder.decode(value, { stream: true });
          const parts = sseBuffer.split('\n\n');
          sseBuffer = parts.pop() || '';

          for (const part of parts) {
            const line = part
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;

            const payload = JSON.parse(line.slice(6)) as {
              type: string;
              text?: string;
              message?: string;
              model?: string;
            };

            if (payload.type === 'error') {
              throw new Error(payload.message || 'Model generation failed.');
            }

            if (payload.type === 'model-fallback' && payload.model === 'gemini-3.5-flash-lite') {
              setModel('gemini-3.5-flash-lite');
            }

            if (payload.type === 'retry-reset') {
              rawBuffer = '';
              appliedCount = 0;
              latestFiles = snapshotFiles;
              setActiveWritingPath(null);
              setActiveWritingFile(null);
              continue;
            }

            if (payload.type === 'chunk' && payload.text) {
              if (measuredThinkingMs === undefined) {
                measuredThinkingMs = Math.max(100, Date.now() - requestStartedAt);
              }
              rawBuffer += payload.text;
              const parsed = parseBuilderStream(rawBuffer);
              setActiveWritingPath(parsed.activeWritingPath);
              setActiveWritingFile(parsed.activeWritingFile);
              if (parsed.activeWritingPath) {
                setActiveFilePath(parsed.activeWritingPath);
              }

              const totalOps =
                parsed.completedFiles.length + parsed.deletedPaths.length;
              let fileChanges = undefined;

              if (totalOps > appliedCount) {
                const applied = applyParsedFiles(
                  snapshotFiles,
                  parsed.completedFiles,
                  parsed.deletedPaths,
                );
                latestFiles = applied.nextFiles;
                fileChanges = applied.changes;
                appliedCount = totalOps;
                const lastUpdated = [...applied.changes]
                  .reverse()
                  .find((c) => c.action !== 'deleted');
                if (lastUpdated) {
                  setActiveFilePath(lastUpdated.path);
                }
              }

              setProjects((prev) =>
                prev.map((p) => {
                  if (p.id !== projectId) return p;
                  const nextTasks = parsed.updatedTasks || p.tasks;
                  return {
                    ...p,
                    name: parsed.projectMeta?.name || p.name,
                    goal: parsed.projectMeta?.goal || p.goal,
                    updatedAt: Date.now(),
                    files: latestFiles,
                    tasks: nextTasks,
                    chatHistory: p.chatHistory.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            text: parsed.displayText,
                            thinkingMs: measuredThinkingMs,
                            tasksSnapshot: nextTasks,
                            followUpSuggestions:
                              parsed.suggestions.length > 0
                                ? parsed.suggestions
                                : m.followUpSuggestions,
                            fileChanges: fileChanges ?? m.fileChanges,
                          }
                        : m,
                    ),
                  };
                }),
              );
            }
          }
          }
        };

        try {
          await runBuildStream();
        } catch (firstErr) {
          if (
            rawBuffer.length === 0 &&
            !(firstErr instanceof DOMException && firstErr.name === 'AbortError') &&
            isTransientNetworkError(firstErr)
          ) {
            await new Promise((r) => setTimeout(r, 350));
            await runBuildStream();
          } else {
            throw firstErr;
          }
        }

        const finalParsed = parseBuilderStream(rawBuffer);
        const finalApplied = applyParsedFiles(
          snapshotFiles,
          finalParsed.completedFiles,
          finalParsed.deletedPaths,
        );

        if (finalApplied.changes.length > 0) {
          setConsoleEntries([]);
          setPreviewRefreshNonce((n) => n + 1);
          setWorkspaceView((prev) => (prev === 'split' ? 'split' : 'preview'));
          setMobilePanel('workspace');
        }

        setProjects((prev) =>
          prev.map((p) => {
            if (p.id !== projectId) return p;
            const nextTasks = finalParsed.updatedTasks || p.tasks;
            return {
              ...p,
              name: finalParsed.projectMeta?.name || p.name,
              goal: finalParsed.projectMeta?.goal || p.goal,
              updatedAt: Date.now(),
              files:
                finalApplied.changes.length > 0 ? finalApplied.nextFiles : p.files,
              tasks: nextTasks,
              chatHistory: p.chatHistory.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: finalParsed.displayText || 'Updated project files.',
                      thinkingMs: measuredThinkingMs,
                      tasksSnapshot: nextTasks,
                      followUpSuggestions:
                        finalParsed.suggestions.length > 0
                          ? finalParsed.suggestions
                          : m.followUpSuggestions,
                      checkpointFiles: isInitialStarter ? undefined : snapshotFiles,
                      fileChanges:
                        finalApplied.changes.length > 0
                          ? finalApplied.changes
                          : m.fileChanges,
                      isStreaming: false,
                    }
                  : m,
              ),
            };
          }),
        );
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const errorMessage = isAbort
          ? 'Generation stopped by user.'
          : isTransientNetworkError(err)
            ? await diagnoseNetworkFailure()
            : err instanceof Error
              ? err.message
              : 'Build stream interrupted.';

        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  chatHistory: p.chatHistory.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isStreaming: false,
                          error: isAbort ? undefined : errorMessage,
                          text: isAbort
                            ? m.text || 'Build cancelled.'
                            : m.text,
                        }
                      : m,
                  ),
                }
              : p,
          ),
        );
      } finally {
        setIsStreaming(false);
        setActivePrompt(null);
        setActiveWritingPath(null);
        setActiveWritingFile(null);
        abortRef.current = null;
      }
    },
    [activeProject, isStreaming, model, thinkingLevel],
  );

  const handleSendChatMessage = useCallback(
    async (
      promptText: string,
      overrideChat?: Project,
      attachments?: ChatAttachment[],
      mediaOptions?: {
        mode?: 'chat' | 'image' | 'video';
        aspectRatio?: string;
        imageQuality?: 'standard' | 'hd';
        duration?: string;
      },
    ) => {
      const targetChat = overrideChat || activeProject;
      if (!targetChat || isStreaming) return;

      const requestedMediaMode =
        mediaOptions?.mode === 'image' || mediaOptions?.mode === 'video'
          ? mediaOptions.mode
          : mediaOptions?.mode === 'chat'
            ? null
            : detectRequestedMediaMode(promptText);

      const userMsg: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        text: promptText,
        timestamp: Date.now(),
        attachments: attachments && attachments.length > 0 ? attachments : undefined,
      };

      const assistantMsgId = `msg_${Date.now()}_a`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        timestamp: Date.now(),
        isStreaming: true,
        mediaStatus:
          requestedMediaMode === 'video'
            ? 'Creating video... (this takes ~30–60s)'
            : requestedMediaMode === 'image'
              ? 'Generating image...'
              : undefined,
      };

      const chatId = targetChat.id;
      const snapshotHistory = targetChat.chatHistory;

      setProjects((prev) =>
        prev.map((p) =>
          p.id === chatId
            ? {
                ...p,
                updatedAt: Date.now(),
                chatHistory: [...p.chatHistory, userMsg, assistantPlaceholder],
              }
            : p,
        ),
      );

      setIsStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;

      if (requestedMediaMode === 'image' || requestedMediaMode === 'video') {
        try {
          const serializedAttachments = attachments?.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            isImage: a.isImage,
            data: a.data,
          }));

          const startRes = await fetch('/api/studio/media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              mode: requestedMediaMode,
              prompt: promptText,
              aspectRatio: mediaOptions?.aspectRatio,
              imageQuality: mediaOptions?.imageQuality,
              duration: mediaOptions?.duration,
              attachments: serializedAttachments,
            }),
          });

          const startData = (await startRes.json()) as {
            status?: string;
            interactionId?: string;
            caption?: string;
            error?: string;
            media?: Array<{
              kind: 'image' | 'video';
              url: string;
              mimeType: string;
              aspectRatio?: string;
            }>;
          };

          if (!startRes.ok) {
            throw new Error(startData.error || `Media generation failed (${startRes.status})`);
          }

          let finalMediaList = startData.media || [];
          const captionText = startData.caption || '';

          if (
            requestedMediaMode === 'video' &&
            startData.status !== 'completed' &&
            startData.interactionId
          ) {
            const startedAt = Date.now();
            const pollUrl = `/api/studio/media?interactionId=${encodeURIComponent(startData.interactionId)}`;

            while (!controller.signal.aborted) {
              await new Promise<void>((resolve, reject) => {
                const timer = window.setTimeout(resolve, 3000);
                controller.signal.addEventListener(
                  'abort',
                  () => {
                    window.clearTimeout(timer);
                    reject(new DOMException('Aborted', 'AbortError'));
                  },
                  { once: true },
                );
              });

              const elapsed = Math.round((Date.now() - startedAt) / 1000);
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === chatId
                    ? {
                        ...p,
                        chatHistory: p.chatHistory.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, mediaStatus: `Rendering video... ${elapsed}s` }
                            : m,
                        ),
                      }
                    : p,
                ),
              );

              const pollRes = await fetch(pollUrl, {
                cache: 'no-store',
                signal: controller.signal,
              });
              const pollData = (await pollRes.json()) as {
                status?: string;
                error?: string;
                media?: Array<{
                  kind: 'image' | 'video';
                  url: string;
                  mimeType: string;
                  aspectRatio?: string;
                }>;
              };

              if (!pollRes.ok || pollData.status === 'failed') {
                throw new Error(pollData.error || 'Video generation failed.');
              }

              if (pollData.status === 'completed' && pollData.media?.length) {
                finalMediaList = pollData.media;
                break;
              }

              if (elapsed > 240) {
                throw new Error('Video generation timed out. Please try a shorter 5s clip.');
              }
            }
          }

          const mappedMedia: GeneratedMedia[] = finalMediaList.map((item, idx) => ({
            id: `media_${Date.now()}_${idx}`,
            kind: item.kind,
            url: item.url,
            mimeType: item.mimeType,
            prompt: promptText,
            aspectRatio: item.aspectRatio || mediaOptions?.aspectRatio,
          }));

          setProjects((prev) =>
            prev.map((p) =>
              p.id === chatId
                ? {
                    ...p,
                    updatedAt: Date.now(),
                    chatHistory: p.chatHistory.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            text:
                              captionText ||
                              (requestedMediaMode === 'video'
                                ? 'Created your video.'
                                : 'Generated your image.'),
                            generatedMedia: mappedMedia,
                            mediaStatus: undefined,
                            isStreaming: false,
                          }
                        : m,
                    ),
                  }
                : p,
            ),
          );
        } catch (err) {
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          const errorMessage = isAbort
            ? 'Cancelled.'
            : isTransientNetworkError(err)
              ? await diagnoseNetworkFailure()
              : err instanceof Error
                ? err.message
                : 'Media generation failed.';
          setProjects((prev) =>
            prev.map((p) =>
              p.id === chatId
                ? {
                    ...p,
                    chatHistory: p.chatHistory.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isStreaming: false,
                            mediaStatus: undefined,
                            error: isAbort ? undefined : errorMessage,
                            text: isAbort ? 'Generation cancelled.' : m.text,
                          }
                        : m,
                    ),
                  }
                : p,
            ),
          );
        } finally {
          setIsStreaming(false);
          abortRef.current = null;
        }
        return;
      }

      let buffer = '';

      try {
        const serializedAttachments = attachments?.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          isImage: a.isImage,
          data: a.data,
        }));

        const runChatStream = async () => {
          const response = await fetch('/api/studio/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              prompt: promptText,
              attachments: serializedAttachments,
              chatHistory: snapshotHistory.map((m) => ({ role: m.role, text: m.text })),
              model,
              thinkingLevel,
              systemInstruction: targetChat.systemInstruction,
              webSearch: webSearchEnabled,
            }),
          });

          if (!response.ok || !response.body) {
            if (response.status === 404) {
              throw new Error(
                'API route not found (404). Redeploy the latest code with the /api folder to Vercel and set GEMINI_API_KEY in Vercel Environment Variables.',
              );
            }
            let detail = `Chat request failed (${response.status})`;
            try {
              const errJson = (await response.json()) as { error?: string; message?: string };
              if (errJson.error || errJson.message) {
                detail = errJson.error || errJson.message || detail;
              }
            } catch {
              // Keep default HTTP message
            }
            throw new Error(detail);
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            sseBuffer += decoder.decode(value, { stream: true });
          const parts = sseBuffer.split('\n\n');
          sseBuffer = parts.pop() || '';

          for (const part of parts) {
            const line = part
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;

            const payload = JSON.parse(line.slice(6)) as {
              type: string;
              text?: string;
              message?: string;
              model?: string;
              status?: string;
              sources?: GroundingSource[];
              queries?: string[];
            };

            if (payload.type === 'error') {
              throw new Error(payload.message || 'Chat response failed.');
            }

            if (payload.type === 'model-fallback' && payload.model === 'gemini-3.5-flash-lite') {
              setModel('gemini-3.5-flash-lite');
            }

            if (payload.type === 'retry-reset') {
              buffer = '';
              continue;
            }

            if (payload.type === 'search-status' && payload.status) {
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === chatId
                    ? {
                        ...p,
                        chatHistory: p.chatHistory.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, searchStatus: payload.status }
                            : m,
                        ),
                      }
                    : p,
                ),
              );
            }

            if (payload.type === 'sources' && Array.isArray(payload.sources)) {
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === chatId
                    ? {
                        ...p,
                        chatHistory: p.chatHistory.map((m) =>
                          m.id === assistantMsgId
                            ? {
                                ...m,
                                sources: payload.sources,
                                searchQueries: payload.queries,
                              }
                            : m,
                        ),
                      }
                    : p,
                ),
              );
            }

            if (payload.type === 'chunk' && payload.text) {
              buffer += payload.text;
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === chatId
                    ? {
                        ...p,
                        updatedAt: Date.now(),
                        chatHistory: p.chatHistory.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, text: buffer, searchStatus: undefined }
                            : m,
                        ),
                      }
                    : p,
                ),
              );
            }
          }
          }
        };

        try {
          await runChatStream();
        } catch (firstErr) {
          if (
            buffer.length === 0 &&
            !(firstErr instanceof DOMException && firstErr.name === 'AbortError') &&
            isTransientNetworkError(firstErr)
          ) {
            await new Promise((r) => setTimeout(r, 350));
            await runChatStream();
          } else {
            throw firstErr;
          }
        }

        setProjects((prev) =>
          prev.map((p) =>
            p.id === chatId
              ? {
                  ...p,
                  updatedAt: Date.now(),
                  chatHistory: p.chatHistory.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          text: buffer || 'Done.',
                          searchStatus: undefined,
                          isStreaming: false,
                        }
                      : m,
                  ),
                }
              : p,
          ),
        );
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const errorMessage = isAbort
          ? 'Stopped.'
          : isTransientNetworkError(err)
            ? await diagnoseNetworkFailure()
            : err instanceof Error
              ? err.message
              : 'Chat stream interrupted.';

        setProjects((prev) =>
          prev.map((p) =>
            p.id === chatId
              ? {
                  ...p,
                  chatHistory: p.chatHistory.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          isStreaming: false,
                          error: isAbort ? undefined : errorMessage,
                          text: isAbort ? m.text || 'Cancelled.' : m.text,
                        }
                      : m,
                  ),
                }
              : p,
          ),
        );
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [activeProject, isStreaming, model, thinkingLevel, webSearchEnabled],
  );

  const handleRefreshSuggestions = useCallback(
    async (msgId: string, mode: 'project' | 'chat') => {
      if (!activeProject || isRefreshingSuggestions) return;
      setIsRefreshingSuggestions(true);
      const projectId = activeProject.id;
      try {
        const res = await fetch('/api/studio/suggestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            projectName: activeProject.name,
            projectGoal: activeProject.goal,
            files: activeProject.files.map((f) => ({ path: f.path, content: '' })),
            recentMessages: activeProject.chatHistory
              .slice(-4)
              .map((m) => ({ role: m.role, text: m.text.slice(0, 400) })),
            model,
          }),
        });
        if (!res.ok) throw new Error('Unable to refresh suggestions');
        const data = (await res.json()) as { suggestions?: string[] };
        const nextSuggestions = Array.isArray(data.suggestions)
          ? data.suggestions.filter((s) => typeof s === 'string' && s.trim()).slice(0, 3)
          : [];
        if (nextSuggestions.length > 0) {
          setProjects((prev) =>
            prev.map((p) =>
              p.id === projectId
                ? {
                    ...p,
                    chatHistory: p.chatHistory.map((m) =>
                      m.id === msgId
                        ? { ...m, followUpSuggestions: nextSuggestions }
                        : m,
                    ),
                  }
                : p,
            ),
          );
        }
      } catch {
        // Fallback suggestions if quota or offline
        const fallback =
          mode === 'chat'
            ? [
                'Show edge cases and TypeScript types for this approach',
                'How would I test this cleanly?',
                'Summarize the key trade-offs concisely',
              ]
            : [
                'Add keyboard shortcuts and quick filter controls',
                'Refine responsive mobile layout and spacing',
                'Add export/import JSON backup support',
              ];
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  chatHistory: p.chatHistory.map((m) =>
                    m.id === msgId ? { ...m, followUpSuggestions: fallback } : m,
                  ),
                }
              : p,
          ),
        );
      } finally {
        setIsRefreshingSuggestions(false);
      }
    },
    [activeProject, isRefreshingSuggestions, model],
  );

  const handleStopStream = () => {
    abortRef.current?.abort();
  };

  const handleRunAudit = async () => {
    if (!activeProject || isAuditing) return;
    setIsAuditing(true);
    setAuditError(null);
    try {
      const response = await fetch('/api/studio/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: activeProject.name,
          projectGoal: activeProject.goal,
          files: activeProject.files,
          tasks: activeProject.tasks,
          runtimeErrors,
          model,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Audit failed.');
      }
      setAuditReport(data as AuditReport);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to complete audit.');
    } finally {
      setIsAuditing(false);
    }
  };

  const handleCreatePlannedProject = async (
    idea: string,
    attachments?: ChatAttachment[],
  ) => {
    const cleanIdea = idea.trim();
    const hasAttachments = Boolean(attachments && attachments.length > 0);
    if ((!cleanIdea && !hasAttachments) || isStreaming) return;
    setPlanError(null);

    const rawTitle = cleanIdea || attachments?.[0]?.name || 'New Project';
    const words = rawTitle.split(/\s+/).slice(0, 5).join(' ');
    const quickTitle =
      words.length > 36 ? `${words.slice(0, 36).trim()}...` : words || 'New Project';

    const newProject: Project = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'project',
      name: quickTitle,
      goal: cleanIdea || `Build an application based on ${attachments?.map((a) => a.name).join(', ')}`,
      updatedAt: Date.now(),
      files: EMPTY_STARTER_FILES.map((f) => ({ ...f })),
      tasks: [],
      chatHistory: [],
      systemInstruction: '',
    };

    setProjects((prev) => [newProject, ...prev]);
    setActiveProjectId(newProject.id);
    setIsLibraryOpen(false);
    setWorkspaceView((prev) => (prev === 'split' ? 'split' : 'preview'));
    setActiveSidebarMode('build');
    setScreenMode('workspace');

    await handleSendPrompt(cleanIdea, newProject, attachments);
  };

  const handleStartNewChat = async (
    prompt: string,
    attachments?: ChatAttachment[],
  ) => {
    const cleanPrompt = prompt.trim();
    const hasAttachments = Boolean(attachments && attachments.length > 0);
    if ((!cleanPrompt && !hasAttachments) || isStreaming) return;
    const baseTitle = cleanPrompt || attachments?.[0]?.name || 'New Chat';
    const shortTitle =
      baseTitle.length > 42 ? `${baseTitle.slice(0, 42).trim()}...` : baseTitle;
    const chatSession: Project = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'chat',
      name: shortTitle || 'New Chat',
      goal: '',
      updatedAt: Date.now(),
      files: [],
      tasks: [],
      chatHistory: [],
      systemInstruction: '',
    };

    setProjects((prev) => [chatSession, ...prev]);
    setActiveProjectId(chatSession.id);
    setScreenMode('workspace');
    await handleSendChatMessage(cleanPrompt, chatSession, attachments);
  };

  const handleRegenerateLastChat = useCallback(() => {
    if (!activeProject || activeProject.kind !== 'chat' || isStreaming) return;
    let lastUserIndex = -1;
    for (let i = activeProject.chatHistory.length - 1; i >= 0; i--) {
      if (activeProject.chatHistory[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) return;
    const lastUserMsg = activeProject.chatHistory[lastUserIndex];
    const trimmedHistory = activeProject.chatHistory.slice(0, lastUserIndex);
    const trimmedChat: Project = {
      ...activeProject,
      chatHistory: trimmedHistory,
    };
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? trimmedChat : p)),
    );
    handleSendChatMessage(
      lastUserMsg.text,
      trimmedChat,
      lastUserMsg.attachments,
    );
  }, [activeProject, isStreaming, handleSendChatMessage]);

  const handleRetryLastProject = useCallback(() => {
    if (!activeProject || activeProject.kind === 'chat' || isStreaming) return;
    let lastUserIndex = -1;
    for (let i = activeProject.chatHistory.length - 1; i >= 0; i--) {
      if (activeProject.chatHistory[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) return;
    const lastUserMsg = activeProject.chatHistory[lastUserIndex];
    const trimmedHistory = activeProject.chatHistory.slice(0, lastUserIndex);
    const trimmedProject: Project = {
      ...activeProject,
      chatHistory: trimmedHistory,
    };
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? trimmedProject : p)),
    );
    handleSendPrompt(
      lastUserMsg.text,
      trimmedProject,
      lastUserMsg.attachments,
    );
  }, [activeProject, isStreaming, handleSendPrompt]);

  const handleClearChat = useCallback(() => {
    if (!activeProject || activeProject.kind !== 'chat' || isStreaming) return;
    updateActiveProject((p) => ({
      ...p,
      updatedAt: Date.now(),
      chatHistory: [],
    }));
  }, [activeProject, isStreaming, updateActiveProject]);

  const handleConvertChatToProject = async () => {
    if (!activeProject || activeProject.kind !== 'chat') return;
    const transcript = activeProject.chatHistory
      .slice(-6)
      .map((m) => `${m.role}: ${m.text}`)
      .join('\n\n');
    await handleCreatePlannedProject(
      `Turn this discussion into a working web application:\n\n${transcript}`,
    );
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => {
      const filtered = prev.filter((p) => p.id !== id);
      if (filtered.length === 0) {
        setActiveProjectId('');
        setScreenMode('home');
      } else if (activeProject?.id === id) {
        setActiveProjectId(filtered[0].id);
      }
      return filtered;
    });
  };

  const handleExportZip = async () => {
    if (!activeProject || activeProject.kind === 'chat' || isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    try {
      await exportProjectAsZip(activeProject);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportHtml = () => {
    if (!activeProject || activeProject.kind === 'chat') return;
    setShowExportMenu(false);
    exportProjectAsHtml(activeProject);
  };

  const handleRestoreCheckpoint = useCallback(
    (filesToRestore: VirtualFile[]) => {
      if (!activeProject || isStreaming) return;
      updateActiveProject((p) => ({
        ...p,
        updatedAt: Date.now(),
        files: filesToRestore.map((f) => ({ ...f })),
      }));
      setConsoleEntries([]);
      setPreviewRefreshNonce((n) => n + 1);
      setWorkspaceView((prev) => (prev === 'split' ? 'split' : 'preview'));
      setMobilePanel('workspace');
    },
    [activeProject, isStreaming, updateActiveProject],
  );

  const handleSelectElement = useCallback((info: SelectedElementInfo) => {
    const label = info.ariaLabel || info.text;
    const targetDesc = label
      ? `<${info.tag}> ("${label.slice(0, 40)}")`
      : info.id
        ? `<${info.tag}#${info.id}>`
        : `<${info.tag}>`;
    setActiveSidebarMode('build');
    setMobilePanel('builder');
    setPrefillPrompt({
      id: Date.now(),
      text: `Update the ${targetDesc} element: `,
    });
  }, []);

  const effectiveMode = activeProject ? screenMode : 'home';
  const isChatMode = effectiveMode === 'workspace' && activeProject?.kind === 'chat';
  const activeViewKey =
    effectiveMode === 'home' || !activeProject
      ? 'home'
      : isChatMode
        ? `chat-${activeProject.id}`
        : `project-${activeProject.id}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F7F8FA] dark:bg-[#111214] text-slate-900 dark:text-[#ECEEF1]">
        {/* Studio Top Bar (3-zone contract) */}
        <header className="h-12 px-4 bg-[#F7F8FA] dark:bg-[#111214] border-b border-slate-200/80 dark:border-[#26282C] flex items-center justify-between gap-8 shrink-0">
          {/* Zone 1: Brand + Current Context */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setScreenMode('home')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
            >
              <StudioMark />
              <span className="font-display font-semibold text-sm tracking-tight text-slate-900 dark:text-[#ECEEF1]">
                AizerStudio
              </span>
            </button>

            {effectiveMode === 'workspace' && activeProject && (
              <>
                <span className="text-slate-300 dark:text-[#444746] select-none">/</span>
                <input
                  type="text"
                  value={activeProject.name}
                  onChange={(e) =>
                    updateActiveProject((p) => ({
                      ...p,
                      name: e.target.value,
                      updatedAt: Date.now(),
                    }))
                  }
                  aria-label="Project name"
                  className="text-sm font-medium text-slate-700 dark:text-[#C4C7C5] bg-transparent hover:bg-slate-200/60 dark:hover:bg-[#1A1B1E] focus:bg-white dark:focus:bg-[#1A1B1E] px-2 py-1 rounded-md focus:outline-none truncate max-w-[180px] sm:max-w-[260px]"
                />
              </>
            )}
          </div>

          {/* Zone 2: Clean Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-[#9AA0A6] shrink-0">
            <button
              type="button"
              onClick={() => setScreenMode('home')}
              className={`hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveMode === 'home' ? 'text-slate-900 dark:text-[#ECEEF1]' : ''
              }`}
            >
              New
            </button>
            <button
              type="button"
              onClick={() => setIsLibraryOpen(true)}
              className="hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Projects
            </button>
            {activeProject && (
              <button
                type="button"
                onClick={() => {
                  setScreenMode('workspace');
                  if (activeProject.kind !== 'chat') {
                    setActiveSidebarMode('build');
                  }
                }}
                className="hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Workbench
              </button>
            )}
            {activeProject && activeProject.kind !== 'chat' && (
              <button
                type="button"
                onClick={() => {
                  setScreenMode('workspace');
                  setActiveSidebarMode('complete');
                }}
                className="hover:text-slate-900 dark:hover:text-[#ECEEF1] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Checklist
              </button>
            )}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => setScreenMode('home')}
              className="md:hidden px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#2E3035] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              + New
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E] transition-colors cursor-pointer"
              aria-label="Toggle color theme"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {effectiveMode === 'home' || isChatMode ? (
              <button
                type="button"
                onClick={() => setIsLibraryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Library</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowExportMenu((s) => !s)}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExporting ? 'Exporting...' : 'Export'}</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>

                <AnimatePresence>
                  {showExportMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#34373D] shadow-xl p-1.5 z-40"
                    >
                      <button
                        type="button"
                        onClick={handleExportZip}
                        className="w-full px-3 py-2 text-left text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-[#26282D] flex items-center gap-2.5 text-slate-800 dark:text-[#ECEEF1] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA]" />
                        <div>
                          <div className="font-medium">Project Source (.zip)</div>
                          <div className="text-[11px] text-slate-500 dark:text-[#9AA0A6]">
                            Complete Vite + React bundle
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportHtml}
                        className="w-full px-3 py-2 text-left text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-[#26282D] flex items-center gap-2.5 text-slate-800 dark:text-[#ECEEF1] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA]" />
                        <div>
                          <div className="font-medium">Standalone App (.html)</div>
                          <div className="text-[11px] text-slate-500 dark:text-[#9AA0A6]">
                            Single-file portable build
                          </div>
                        </div>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </header>

        {/* Mobile Pane Switcher (only in App Project workspace) */}
        {effectiveMode === 'workspace' && !isChatMode && (
          <div className="lg:hidden px-3 py-2 bg-[#F7F8FA] dark:bg-[#111214] border-b border-slate-200 dark:border-[#26282C] flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#1A1B1E] rounded-lg w-full">
              <button
                type="button"
                onClick={() => setMobilePanel('builder')}
                className={`flex-1 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  mobilePanel === 'builder'
                    ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                    : 'text-slate-600 dark:text-[#9AA0A6]'
                }`}
              >
                Chat & Plan
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel('workspace');
                  setWorkspaceView('preview');
                }}
                className={`flex-1 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  mobilePanel === 'workspace' && workspaceView !== 'code'
                    ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                    : 'text-slate-600 dark:text-[#9AA0A6]'
                }`}
              >
                Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel('workspace');
                  setWorkspaceView('code');
                }}
                className={`flex-1 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  mobilePanel === 'workspace' && workspaceView === 'code'
                    ? 'bg-white dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] shadow-xs'
                    : 'text-slate-600 dark:text-[#9AA0A6]'
                }`}
              >
                Code
              </button>
            </div>
          </div>
        )}

        {/* Main Studio Body */}
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Slim Studio Icon Rail */}
          <div className="hidden lg:flex w-12 shrink-0 flex-col items-center justify-between py-3 border-r border-slate-200/80 dark:border-[#26282C] bg-[#F7F8FA] dark:bg-[#111214]">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setScreenMode('home')}
                title="New Project or Chat"
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  effectiveMode === 'home'
                    ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                    : 'text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E]'
                }`}
              >
                {effectiveMode === 'home' ? (
                  <Home className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
              </button>

              {activeProject && (
                <button
                  type="button"
                  onClick={() => {
                    setScreenMode('workspace');
                    setActiveSidebarMode('build');
                  }}
                  title="Active Workspace Chat"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    effectiveMode === 'workspace' &&
                    (isChatMode || activeSidebarMode === 'build')
                      ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                      : 'text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              )}

              {activeProject && activeProject.kind !== 'chat' && (
                <button
                  type="button"
                  onClick={() => {
                    setScreenMode('workspace');
                    setActiveSidebarMode('complete');
                  }}
                  title="Plan & Audit"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    effectiveMode === 'workspace' && activeSidebarMode === 'complete'
                      ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                      : 'text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E]'
                  }`}
                >
                  <ListChecks className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsLibraryOpen(true)}
                title="Saved Projects & Chats"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E] transition-colors cursor-pointer"
              >
                <FolderKanban className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsCommandPaletteOpen(true)}
                title="Command Palette (Ctrl/Cmd + K)"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E] transition-colors cursor-pointer"
              >
                <Command className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-[#9AA0A6] hover:bg-slate-200/70 dark:hover:bg-[#1A1B1E] transition-colors cursor-pointer"
              aria-label="Toggle color theme"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {effectiveMode === 'home' || !activeProject ? (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-w-0 min-h-0 flex"
              >
                <StudioHome
                  projects={projects}
                  model={model}
                  onChangeModel={setModel}
                  thinkingLevel={thinkingLevel}
                  onChangeThinkingLevel={setThinkingLevel}
                  onStartNewProject={handleCreatePlannedProject}
                  onStartNewChat={handleStartNewChat}
                  onOpenProject={(id) => {
                    setActiveProjectId(id);
                    setScreenMode('workspace');
                  }}
                  onDeleteProject={handleDeleteProject}
                  isStarting={isPlanning || isStreaming}
                  startError={planError}
                />
              </motion.div>
            ) : isChatMode ? (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-w-0 min-h-0 flex"
              >
                <ChatWorkspace
                  chatTitle={activeProject.name}
                  messages={activeProject.chatHistory}
                  model={model}
                  onChangeModel={setModel}
                  thinkingLevel={thinkingLevel}
                  onChangeThinkingLevel={setThinkingLevel}
                  systemInstruction={activeProject.systemInstruction}
                  onChangeSystemInstruction={(val) =>
                    updateActiveProject((p) => ({
                      ...p,
                      systemInstruction: val,
                      updatedAt: Date.now(),
                    }))
                  }
                  onSendMessage={(text, attachments, mediaOptions) =>
                    handleSendChatMessage(text, undefined, attachments, mediaOptions)
                  }
                  onRegenerateLast={handleRegenerateLastChat}
                  onClearChat={handleClearChat}
                  onStopStream={handleStopStream}
                  isStreaming={isStreaming}
                  onConvertToProject={handleConvertChatToProject}
                  isConverting={isPlanning || isStreaming}
                  onRefreshChatSuggestions={(msgId) =>
                    handleRefreshSuggestions(msgId, 'chat')
                  }
                  isRefreshingSuggestions={isRefreshingSuggestions}
                  webSearchEnabled={webSearchEnabled}
                  onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
                />
              </motion.div>
            ) : (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-w-0 min-h-0 flex flex-col lg:flex-row"
              >
                {/* Left Chat & Plan Column */}
                <div
                  className={`h-full min-h-0 ${
                    mobilePanel === 'builder' ? 'flex flex-1 lg:flex-none' : 'hidden lg:flex'
                  }`}
                >
                  <BuilderSidebar
                    activeSidebarMode={activeSidebarMode}
                    onChangeSidebarMode={setActiveSidebarMode}
                    projectGoal={activeProject.goal}
                    onUpdateGoal={(goal) =>
                      updateActiveProject((p) => ({ ...p, goal, updatedAt: Date.now() }))
                    }
                    messages={activeProject.chatHistory}
                    tasks={activeProject.tasks}
                    onToggleTask={(taskId) =>
                      updateActiveProject((p) => ({
                        ...p,
                        updatedAt: Date.now(),
                        tasks: p.tasks.map((t) =>
                          t.id === taskId
                            ? { ...t, status: t.status === 'done' ? 'pending' : 'done' }
                            : t,
                        ),
                      }))
                    }
                    onAddTask={(title) =>
                      updateActiveProject((p) => ({
                        ...p,
                        updatedAt: Date.now(),
                        tasks: [
                          ...p.tasks,
                          { id: `t_${Date.now().toString(36)}`, title, status: 'pending' },
                        ],
                      }))
                    }
                    onDeleteTask={(taskId) =>
                      updateActiveProject((p) => ({
                        ...p,
                        updatedAt: Date.now(),
                        tasks: p.tasks.filter((t) => t.id !== taskId),
                      }))
                    }
                    onSendPrompt={(text, attachments) =>
                      handleSendPrompt(text, undefined, attachments)
                    }
                    onStopStream={handleStopStream}
                    isStreaming={isStreaming}
                    activeWritingPath={activeWritingPath}
                    model={model}
                    onChangeModel={setModel}
                    thinkingLevel={thinkingLevel}
                    onChangeThinkingLevel={setThinkingLevel}
                    systemInstruction={activeProject.systemInstruction}
                    onChangeSystemInstruction={(val) =>
                      updateActiveProject((p) => ({
                        ...p,
                        systemInstruction: val,
                        updatedAt: Date.now(),
                      }))
                    }
                    runtimeErrors={runtimeErrors}
                    onOpenFileInCode={(filePath) => {
                      setActiveFilePath(filePath);
                      setWorkspaceView((prev) => (prev === 'split' ? 'split' : 'code'));
                      setMobilePanel('workspace');
                    }}
                    onRestoreCheckpoint={handleRestoreCheckpoint}
                    prefillPrompt={prefillPrompt}
                    onRunAudit={handleRunAudit}
                    auditReport={auditReport}
                    isAuditing={isAuditing}
                    auditError={auditError}
                    onRefreshSuggestions={(msgId) =>
                      handleRefreshSuggestions(msgId, 'project')
                    }
                    isRefreshingSuggestions={isRefreshingSuggestions}
                    onRetryLast={handleRetryLastProject}
                  />
                </div>

                {/* Right Framed Preview / Split / Code Surface */}
                <section
                  className={`flex-1 min-w-0 min-h-0 flex-col lg:p-2 lg:pl-0 ${
                    mobilePanel === 'workspace' ? 'flex' : 'hidden lg:flex'
                  }`}
                >
                  <div className="flex-1 min-h-0 flex flex-col lg:rounded-2xl border border-slate-200 dark:border-[#2E3035] overflow-hidden bg-white dark:bg-[#1A1B1E]">
                    <AnimatePresence mode="wait" initial={false}>
                      {workspaceView === 'preview' ? (
                        <motion.div
                          key="preview"
                          initial={{ opacity: 0, x: -12 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 12 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="flex-1 min-h-0 flex flex-col"
                        >
                          <PreviewPane
                            files={activeProject.files}
                            workspaceView={workspaceView}
                            onChangeWorkspaceView={setWorkspaceView}
                            consoleEntries={consoleEntries}
                            onAddConsoleEntry={handleAddConsoleEntry}
                            onClearConsole={handleClearConsole}
                            onFixError={(errMsg) => {
                              setMobilePanel('builder');
                              setActiveSidebarMode('build');
                              handleSendPrompt(
                                `Fix this runtime error in the application:\n\n${errMsg}`,
                              );
                            }}
                            tasks={activeProject.tasks}
                            isStreaming={isStreaming}
                            activePrompt={activePrompt}
                            activeWritingPath={activeWritingPath}
                            onRunNextStep={(task) => {
                              setActiveSidebarMode('build');
                              handleSendPrompt(
                                `Implement this milestone completely and mark task "${task.id}" as done: ${task.title}`,
                              );
                            }}
                            onRunAllRemaining={(pending) => {
                              setActiveSidebarMode('build');
                              const list = pending
                                .map((t) => `- (${t.id}) ${t.title}`)
                                .join('\n');
                              handleSendPrompt(
                                `Implement all remaining milestone steps completely and mark them all as done:\n${list}`,
                              );
                            }}
                            onOpenChecklist={() => {
                              setActiveSidebarMode('complete');
                              setMobilePanel('builder');
                            }}
                            onSelectElement={handleSelectElement}
                            onApplyStylePreset={(stylePrompt) => {
                              setActiveSidebarMode('build');
                              handleSendPrompt(stylePrompt);
                            }}
                            refreshNonce={previewRefreshNonce}
                          />
                        </motion.div>
                      ) : workspaceView === 'split' ? (
                        <motion.div
                          key="split"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="flex-1 min-h-0 flex flex-col lg:flex-row"
                        >
                          <div className="hidden lg:flex lg:w-[48%] min-w-0 min-h-0 flex-col border-r border-slate-200 dark:border-[#2C2E33]">
                            <CodePane
                              isSplitView
                              files={activeProject.files}
                              streamingFile={activeWritingFile}
                              workspaceView={workspaceView}
                              onChangeWorkspaceView={setWorkspaceView}
                              activeFilePath={activeFilePath}
                              onSelectFile={setActiveFilePath}
                              onUpdateFile={(path, content) =>
                                updateActiveProject((p) => ({
                                  ...p,
                                  updatedAt: Date.now(),
                                  files: p.files.map((f) =>
                                    f.path === path ? { ...f, content } : f,
                                  ),
                                }))
                              }
                              onCreateFile={(newPath) => {
                                updateActiveProject((p) => {
                                  if (p.files.some((f) => f.path === newPath)) return p;
                                  return {
                                    ...p,
                                    updatedAt: Date.now(),
                                    files: [...p.files, { path: newPath, content: '' }].sort(
                                      (a, b) => a.path.localeCompare(b.path),
                                    ),
                                  };
                                });
                                setActiveFilePath(newPath);
                              }}
                              onDeleteFile={(targetPath) =>
                                updateActiveProject((p) => ({
                                  ...p,
                                  updatedAt: Date.now(),
                                  files: p.files.filter((f) => f.path !== targetPath),
                                }))
                              }
                              onAskAiAboutFile={(filePath) => {
                                setMobilePanel('builder');
                                setPrefillPrompt({
                                  id: Date.now(),
                                  text: `Update ${filePath}: `,
                                });
                              }}
                            />
                          </div>
                          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                            <PreviewPane
                              files={activeProject.files}
                              workspaceView={workspaceView}
                              onChangeWorkspaceView={setWorkspaceView}
                              consoleEntries={consoleEntries}
                              onAddConsoleEntry={handleAddConsoleEntry}
                              onClearConsole={handleClearConsole}
                              onFixError={(errMsg) => {
                                setMobilePanel('builder');
                                setActiveSidebarMode('build');
                                handleSendPrompt(
                                  `Fix this runtime error in the application:\n\n${errMsg}`,
                                );
                              }}
                              tasks={activeProject.tasks}
                              isStreaming={isStreaming}
                              activePrompt={activePrompt}
                              activeWritingPath={activeWritingPath}
                              onRunNextStep={(task) => {
                                setActiveSidebarMode('build');
                                handleSendPrompt(
                                  `Implement this milestone completely and mark task "${task.id}" as done: ${task.title}`,
                                );
                              }}
                              onRunAllRemaining={(pending) => {
                                setActiveSidebarMode('build');
                                const list = pending
                                  .map((t) => `- (${t.id}) ${t.title}`)
                                  .join('\n');
                                handleSendPrompt(
                                  `Implement all remaining milestone steps completely and mark them all as done:\n${list}`,
                                );
                              }}
                              onOpenChecklist={() => {
                                setActiveSidebarMode('complete');
                                setMobilePanel('builder');
                              }}
                              onSelectElement={handleSelectElement}
                              onApplyStylePreset={(stylePrompt) => {
                                setActiveSidebarMode('build');
                                handleSendPrompt(stylePrompt);
                              }}
                              refreshNonce={previewRefreshNonce}
                            />
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="code"
                          initial={{ opacity: 0, x: 12 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -12 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="flex-1 min-h-0 flex flex-col"
                        >
                          <CodePane
                            files={activeProject.files}
                            streamingFile={activeWritingFile}
                            workspaceView={workspaceView}
                            onChangeWorkspaceView={setWorkspaceView}
                            activeFilePath={activeFilePath}
                            onSelectFile={setActiveFilePath}
                            onUpdateFile={(path, content) =>
                              updateActiveProject((p) => ({
                                ...p,
                                updatedAt: Date.now(),
                                files: p.files.map((f) =>
                                  f.path === path ? { ...f, content } : f,
                                ),
                              }))
                            }
                            onCreateFile={(newPath) => {
                              updateActiveProject((p) => {
                                if (p.files.some((f) => f.path === newPath)) return p;
                                return {
                                  ...p,
                                  updatedAt: Date.now(),
                                  files: [...p.files, { path: newPath, content: '' }].sort(
                                    (a, b) => a.path.localeCompare(b.path),
                                  ),
                                };
                              });
                              setActiveFilePath(newPath);
                            }}
                            onDeleteFile={(targetPath) =>
                              updateActiveProject((p) => ({
                                ...p,
                                updatedAt: Date.now(),
                                files: p.files.filter((f) => f.path !== targetPath),
                              }))
                            }
                            onAskAiAboutFile={(filePath) => {
                              setMobilePanel('builder');
                              setPrefillPrompt({
                                id: Date.now(),
                                text: `Update ${filePath}: `,
                              });
                            }}
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </section>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <ProjectLibraryModal
          isOpen={isLibraryOpen}
          onClose={() => setIsLibraryOpen(false)}
          projects={projects}
          activeProjectId={activeProject?.id || ''}
          onSelectProject={(id) => {
            setActiveProjectId(id);
            setScreenMode('workspace');
          }}
          onDeleteProject={handleDeleteProject}
          onCreatePlannedProject={handleCreatePlannedProject}
          isPlanning={isPlanning || isStreaming}
          planError={planError}
        />

        <CommandPaletteModal
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          projects={projects}
          activeProject={activeProject}
          isWorkspace={effectiveMode === 'workspace'}
          isDark={isDark}
          onGoHome={() => setScreenMode('home')}
          onToggleTheme={() => setIsDark((d) => !d)}
          onOpenProject={(id) => {
            setActiveProjectId(id);
            setScreenMode('workspace');
          }}
          onChangeWorkspaceView={(view) => {
            setWorkspaceView(view);
            setMobilePanel('workspace');
          }}
          onOpenFile={(filePath) => {
            setActiveFilePath(filePath);
            setWorkspaceView((prev) => (prev === 'split' ? 'split' : 'code'));
            setMobilePanel('workspace');
          }}
          onRunAudit={() => {
            setActiveSidebarMode('complete');
            setMobilePanel('builder');
            handleRunAudit();
          }}
          onExportZip={handleExportZip}
          onExportHtml={handleExportHtml}
        />
      </div>
    </MotionConfig>
  );
}
