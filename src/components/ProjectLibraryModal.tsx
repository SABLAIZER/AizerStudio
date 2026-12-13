import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, FolderOpen, Loader2, Trash2, Wand2, X } from 'lucide-react';
import type { Project } from '../types/studio';

interface ProjectLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onCreatePlannedProject: (idea: string) => Promise<void>;
  isPlanning: boolean;
  planError: string | null;
}

export default function ProjectLibraryModal({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onDeleteProject,
  onCreatePlannedProject,
  isPlanning,
  planError,
}: ProjectLibraryModalProps) {
  const [ideaInput, setIdeaInput] = useState('');

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaInput.trim() || isPlanning) return;
    await onCreatePlannedProject(ideaInput.trim());
    setIdeaInput('');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1E1F20] border border-slate-200 dark:border-[#333537] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#333537] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#E3E3E3]">
              Saved Projects & Chats
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#9AA0A6]">
              Start a new project from a prompt or resume any saved build or chat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 dark:text-[#9AA0A6] hover:text-slate-700 dark:hover:text-[#E3E3E3] hover:bg-slate-100 dark:hover:bg-[#282A2C] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <section className="p-4 rounded-xl border border-slate-200 dark:border-[#333537] bg-slate-50 dark:bg-[#131314] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-[#E3E3E3]">
              <Wand2 className="w-4 h-4 text-[#1A73E8] dark:text-[#A8C7FA]" />
              <span>Start a New Project</span>
            </div>
            <form onSubmit={handlePlanSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={ideaInput}
                onChange={(e) => setIdeaInput(e.target.value)}
                placeholder="e.g., A client invoice generator with tax calculations and print view"
                className="flex-1 px-3 py-2 text-sm bg-white dark:bg-[#1E1F20] border border-slate-200 dark:border-[#333537] rounded-lg text-slate-900 dark:text-[#E3E3E3] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA]"
              />
              <button
                type="submit"
                disabled={!ideaInput.trim() || isPlanning}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] rounded-lg hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isPlanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Starting...</span>
                  </>
                ) : (
                  <>
                    <span>Build & Open</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
            {planError && (
              <p className="text-xs text-red-600 dark:text-red-400">{planError}</p>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-[#C4C7C5]">
              Your Saved Projects & Chats ({projects.length})
            </h3>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9AA0A6] py-6 text-center border border-slate-200 dark:border-[#333537] rounded-xl">
                No saved projects or chats yet. Describe an idea above to start your first project.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#2C2D30] border border-slate-200 dark:border-[#333537] rounded-xl overflow-hidden">
                {projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const doneCount = proj.tasks.filter((t) => t.status === 'done').length;
                  return (
                    <div
                      key={proj.id}
                      className={`px-4 py-3 flex items-center justify-between gap-4 ${
                        isActive
                          ? 'bg-blue-50/60 dark:bg-[#A8C7FA]/10'
                          : 'bg-white dark:bg-[#1E1F20] hover:bg-slate-50 dark:hover:bg-[#282A2C]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(proj.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {proj.kind === 'chat' ? (
                          <FolderOpen className="w-4 h-4 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0" />
                        ) : (
                          <FolderOpen className="w-4 h-4 text-slate-400 dark:text-[#9AA0A6] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-[#E3E3E3] truncate">
                            {proj.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
                            {proj.kind === 'chat'
                              ? `Chat · ${proj.chatHistory.length} messages · Updated ${new Date(proj.updatedAt).toLocaleDateString()}`
                              : `${proj.files.length} files · ${doneCount}/${proj.tasks.length} tasks · Updated ${new Date(proj.updatedAt).toLocaleDateString()}`}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {isActive && (
                          <span className="text-xs font-medium text-[#1A73E8] dark:text-[#A8C7FA]">
                            Active
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          className="p-1.5 rounded text-slate-400 dark:text-[#9AA0A6] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          aria-label={`Delete ${proj.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
