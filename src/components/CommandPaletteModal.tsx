import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Code2,
  Columns2,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderOpen,
  MessageSquare,
  Moon,
  Plus,
  Search,
  SearchCheck,
  Sun,
} from 'lucide-react';
import type { Project, WorkspaceViewMode } from '../types/studio';

export interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  activeProject: Project | null;
  isWorkspace: boolean;
  isDark: boolean;
  onGoHome: () => void;
  onToggleTheme: () => void;
  onOpenProject: (id: string) => void;
  onChangeWorkspaceView: (view: WorkspaceViewMode) => void;
  onOpenFile: (path: string) => void;
  onRunAudit: () => void;
  onExportZip: () => void;
  onExportHtml: () => void;
}

export default function CommandPaletteModal({
  isOpen,
  onClose,
  projects,
  activeProject,
  isWorkspace,
  isDark,
  onGoHome,
  onToggleTheme,
  onOpenProject,
  onChangeWorkspaceView,
  onOpenFile,
  onRunAudit,
  onExportZip,
  onExportHtml,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      {
        id: 'act-new',
        group: 'Actions',
        label: 'New Project or Chat',
        hint: 'Launcher',
        icon: <Plus className="w-4 h-4" />,
        onSelect: onGoHome,
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        hint: 'Appearance',
        icon: isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onSelect: onToggleTheme,
      },
    ];

    if (isWorkspace && activeProject && activeProject.kind !== 'chat') {
      list.push(
        {
          id: 'view-preview',
          group: 'Workspace',
          label: 'Switch to Preview View',
          icon: <Eye className="w-4 h-4" />,
          onSelect: () => onChangeWorkspaceView('preview'),
        },
        {
          id: 'view-split',
          group: 'Workspace',
          label: 'Switch to Split View (Code + Preview)',
          icon: <Columns2 className="w-4 h-4" />,
          onSelect: () => onChangeWorkspaceView('split'),
        },
        {
          id: 'view-code',
          group: 'Workspace',
          label: 'Switch to Code View',
          icon: <Code2 className="w-4 h-4" />,
          onSelect: () => onChangeWorkspaceView('code'),
        },
        {
          id: 'act-audit',
          group: 'Workspace',
          label: 'Run Completion Audit',
          icon: <SearchCheck className="w-4 h-4" />,
          onSelect: onRunAudit,
        },
        {
          id: 'act-zip',
          group: 'Export',
          label: 'Export Project as ZIP',
          icon: <Download className="w-4 h-4" />,
          onSelect: onExportZip,
        },
        {
          id: 'act-html',
          group: 'Export',
          label: 'Export Standalone Single HTML',
          icon: <FileText className="w-4 h-4" />,
          onSelect: onExportHtml,
        },
      );

      for (const file of activeProject.files) {
        list.push({
          id: `file-${file.path}`,
          group: 'Project Files',
          label: file.path,
          hint: 'Open in Code',
          icon: <FileCode2 className="w-4 h-4" />,
          onSelect: () => onOpenFile(file.path),
        });
      }
    }

    for (const proj of projects.slice(0, 12)) {
      list.push({
        id: `proj-${proj.id}`,
        group: 'Saved Workspaces',
        label: proj.name,
        hint: proj.kind === 'chat' ? 'Chat' : `${proj.files.length} files`,
        icon:
          proj.kind === 'chat' ? (
            <MessageSquare className="w-4 h-4" />
          ) : (
            <FolderOpen className="w-4 h-4" />
          ),
        onSelect: () => onOpenProject(proj.id),
      });
    }

    return list;
  }, [
    projects,
    activeProject,
    isWorkspace,
    isDark,
    onGoHome,
    onToggleTheme,
    onOpenProject,
    onChangeWorkspaceView,
    onOpenFile,
    onRunAudit,
    onExportZip,
    onExportHtml,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q)),
    );
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((idx) =>
        filteredItems.length === 0 ? 0 : (idx + 1) % filteredItems.length,
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((idx) =>
        filteredItems.length === 0
          ? 0
          : (idx - 1 + filteredItems.length) % filteredItems.length,
      );
      return;
    }
    if (e.key === 'Enter' && filteredItems[selectedIndex]) {
      e.preventDefault();
      filteredItems[selectedIndex].onSelect();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-start justify-center pt-[12vh] px-4"
        >
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#34373D] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#26282C] flex items-center gap-3">
              <Search className="w-4 h-4 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search commands, project files, or saved workspaces..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#7E8288] focus:outline-none"
              />
              <span className="text-[11px] font-mono text-slate-400 dark:text-[#7E8288] shrink-0">
                ESC
              </span>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {filteredItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-[#9AA0A6]">
                  No matching commands or files.
                </p>
              ) : (
                filteredItems.map((item, idx) => {
                  const isActive = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-[#1A73E8] dark:text-[#A8C7FA]'
                          : 'text-slate-700 dark:text-[#D5D8DD] hover:bg-slate-100 dark:hover:bg-[#26282D]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 opacity-80">{item.icon}</span>
                        <span className="truncate font-medium">{item.label}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-[#9AA0A6] shrink-0">
                        {item.hint || item.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
