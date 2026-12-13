import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Eye,
  FileCode2,
  FilePlus2,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { VirtualFile, WorkspaceViewMode } from '../types/studio';

interface CodePaneProps {
  files: VirtualFile[];
  streamingFile?: VirtualFile | null;
  workspaceView: WorkspaceViewMode;
  onChangeWorkspaceView: (view: WorkspaceViewMode) => void;
  activeFilePath: string;
  onSelectFile: (path: string) => void;
  onUpdateFile: (path: string, content: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onAskAiAboutFile: (path: string) => void;
  isSplitView?: boolean;
}

export default function CodePane({
  files,
  streamingFile,
  workspaceView,
  onChangeWorkspaceView,
  activeFilePath,
  onSelectFile,
  onUpdateFile,
  onCreateFile,
  onDeleteFile,
  onAskAiAboutFile,
  isSplitView = false,
}: CodePaneProps) {
  const [newPath, setNewPath] = useState('');
  const [showNewInput, setShowNewInput] = useState(false);
  const [copied, setCopied] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const displayFiles = useMemo(() => {
    if (!streamingFile) return files;
    const exists = files.some((f) => f.path === streamingFile.path);
    if (exists) {
      return files.map((f) => (f.path === streamingFile.path ? streamingFile : f));
    }
    return [...files, streamingFile].sort((a, b) => a.path.localeCompare(b.path));
  }, [files, streamingFile]);

  const activeFile = useMemo(
    () => displayFiles.find((f) => f.path === activeFilePath) || displayFiles[0] || null,
    [displayFiles, activeFilePath],
  );

  const isStreamingActiveFile = Boolean(
    streamingFile && activeFile && streamingFile.path === activeFile.path,
  );

  useEffect(() => {
    if (isStreamingActiveFile && editorRef.current) {
      editorRef.current.scrollTop = editorRef.current.scrollHeight;
    }
  }, [isStreamingActiveFile, activeFile?.content]);

  const lineNumbers = useMemo(() => {
    const count = activeFile ? activeFile.content.split('\n').length : 1;
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }, [activeFile]);

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPath.trim().replace(/^\/+/, '');
    if (!cleaned) return;
    onCreateFile(cleaned);
    setNewPath('');
    setShowNewInput(false);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isStreamingActiveFile) return;
    if (e.key === 'Tab' && activeFile) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next =
        activeFile.content.slice(0, start) + '  ' + activeFile.content.slice(end);
      onUpdateFile(activeFile.path, next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-white dark:bg-[#1A1B1E]">
      {/* Unified Canvas Header */}
      <div className="h-11 px-3 bg-white dark:bg-[#1A1B1E] border-b border-slate-200 dark:border-[#2C2E33] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {!isSplitView && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#111214] rounded-lg border border-slate-200/80 dark:border-[#2E3035] shrink-0">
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
          )}

          {activeFile && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs text-slate-800 dark:text-[#ECEEF1] truncate">
                {activeFile.path}
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-[#9AA0A6] tabular-nums shrink-0">
                {lineNumbers.length} lines
              </span>
              {isStreamingActiveFile && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1A73E8] dark:text-[#A8C7FA] shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Updating</span>
                </span>
              )}
            </div>
          )}
        </div>

        {activeFile && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onAskAiAboutFile(activeFile.path)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1A73E8] dark:text-[#A8C7FA] border border-blue-200 dark:border-[#A8C7FA]/30 rounded-lg hover:bg-blue-50 dark:hover:bg-[#A8C7FA]/10 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Edit with AI</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#34373D] rounded-lg hover:bg-slate-50 dark:hover:bg-[#26282D] cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#81C995]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* File Tree + Editor Split */}
      <div className="flex flex-1 min-h-0">
        <div
          className={`${
            isSplitView ? 'w-40' : 'w-56'
          } shrink-0 border-r border-slate-200 dark:border-[#2C2E33] bg-slate-50/70 dark:bg-[#151619] flex flex-col`}
        >
          <div className="h-9 px-3 border-b border-slate-200/80 dark:border-[#26282C] flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-[#9AA0A6]">
              Files ({displayFiles.length})
            </span>
            <button
              type="button"
              onClick={() => setShowNewInput((s) => !s)}
              title="New file"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#26282D] text-slate-600 dark:text-[#9AA0A6] cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {showNewInput && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-2 border-b border-slate-200 dark:border-[#26282C]"
            >
              <input
                type="text"
                autoFocus
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                placeholder="src/components/Card.tsx"
                className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-[#111214] border border-slate-300 dark:border-[#34373D] rounded focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] text-slate-900 dark:text-[#ECEEF1]"
              />
            </form>
          )}

          <div className="flex-1 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
            {displayFiles.map((file) => {
              const isSelected = activeFile?.path === file.path;
              const isWritingThis = streamingFile?.path === file.path;
              return (
                <div
                  key={file.path}
                  className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA] font-medium'
                      : 'text-slate-700 dark:text-[#C4C7C5] hover:bg-slate-200/60 dark:hover:bg-[#26282D]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFile(file.path)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {isWritingThis ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#1A73E8] dark:text-[#A8C7FA]" />
                    ) : (
                      <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    )}
                    <span className="font-mono truncate">{file.path}</span>
                  </button>
                  {file.path !== 'src/App.tsx' && !isWritingThis && (
                    <button
                      type="button"
                      onClick={() => onDeleteFile(file.path)}
                      title={`Delete ${file.path}`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 dark:text-[#9AA0A6] hover:text-red-500 cursor-pointer transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex overflow-auto bg-white dark:bg-[#111214]">
          {activeFile ? (
            <>
              <div
                aria-hidden="true"
                className="py-4 px-3 text-right select-none font-mono text-xs leading-6 text-slate-400 dark:text-[#5F6368] bg-slate-50/70 dark:bg-[#151619] border-r border-slate-100 dark:border-[#26282C] tabular-nums shrink-0"
              >
                {lineNumbers.map((num) => (
                  <div key={num}>{num}</div>
                ))}
              </div>
              <textarea
                ref={editorRef}
                value={activeFile.content}
                readOnly={isStreamingActiveFile}
                onChange={(e) => onUpdateFile(activeFile.path, e.target.value)}
                onKeyDown={handleEditorKeyDown}
                spellCheck={false}
                className="code-editor flex-1 p-4 font-mono text-xs leading-6 bg-transparent text-slate-900 dark:text-[#ECEEF1] focus:outline-none resize-none whitespace-pre overflow-x-auto min-h-full"
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 dark:text-[#757575]">
              Select or create a file to edit.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
