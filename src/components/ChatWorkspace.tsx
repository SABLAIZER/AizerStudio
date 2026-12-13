import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Code2,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type {
  ChatMessage,
  ModelId,
  ThinkingLevelOption,
} from '../types/studio';
import FormattedMessage from './FormattedMessage';

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  model: ModelId;
  onChangeModel: (m: ModelId) => void;
  thinkingLevel: ThinkingLevelOption;
  onChangeThinkingLevel: (t: ThinkingLevelOption) => void;
  systemInstruction: string;
  onChangeSystemInstruction: (s: string) => void;
  onSendMessage: (text: string) => void;
  onStopStream: () => void;
  isStreaming: boolean;
  onConvertToProject: () => Promise<void>;
  isConverting: boolean;
  onRefreshChatSuggestions: (msgId: string) => Promise<void>;
  isRefreshingSuggestions: boolean;
}

const STARTER_CHAT_PROMPTS = [
  'Design a resilient offline-first sync strategy for a React app',
  'Write a clean TypeScript state machine for an upload workflow',
  'Review common React 19 performance traps and how to avoid them',
  'Compare CSS Grid vs Flexbox for complex multi-pane studio layouts',
];

export default function ChatWorkspace({
  messages,
  model,
  onChangeModel,
  thinkingLevel,
  onChangeThinkingLevel,
  systemInstruction,
  onChangeSystemInstruction,
  onSendMessage,
  onStopStream,
  isStreaming,
  onConvertToProject,
  isConverting,
  onRefreshChatSuggestions,
  isRefreshingSuggestions,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [showRunSettings, setShowRunSettings] = useState(true);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const lastMessage = messages[messages.length - 1];

  return (
    <div className="flex-1 min-h-0 flex bg-[#F7F8FA] dark:bg-[#111214]">
      {/* Center Chat Playground */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="h-11 px-4 border-b border-slate-200/80 dark:border-[#26282C] flex items-center justify-between gap-4 shrink-0">
          <span className="text-xs font-medium text-slate-600 dark:text-[#9AA0A6] tabular-nums">
            Chat Playground · {messages.length} message{messages.length === 1 ? '' : 's'}
          </span>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onConvertToProject}
                disabled={isConverting || isStreaming}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] text-[#1A73E8] dark:text-[#A8C7FA] rounded-lg hover:bg-slate-50 dark:hover:bg-[#26282D] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isConverting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Code2 className="w-3.5 h-3.5" />
                )}
                <span>{isConverting ? 'Creating Project...' : 'Build App from Chat'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowRunSettings((s) => !s)}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-[#C4C7C5] border border-slate-200 dark:border-[#2E3035] rounded-lg hover:bg-slate-100 dark:hover:bg-[#1A1B1E] cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Run Settings</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.length === 0 ? (
              <div className="py-10 space-y-6">
                <div className="text-center space-y-2">
                  <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-[#ECEEF1]">
                    Start prompting
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#9AA0A6]">
                    Discuss ideas, write code snippets, or turn your conversation into a live app project at any time.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {STARTER_CHAT_PROMPTS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => onSendMessage(item)}
                      disabled={isStreaming}
                      className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-[#2A2C31] bg-white dark:bg-[#1A1B1E] hover:border-[#1A73E8] dark:hover:border-[#A8C7FA]/70 transition-colors text-xs text-slate-700 dark:text-[#D5D8DD] flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <span className="leading-relaxed">{item}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA] shrink-0 mt-0.5" />
                    </button>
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
                  <div key={msg.id}>
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl bg-slate-200/80 dark:bg-[#26282D] text-slate-900 dark:text-[#ECEEF1] px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">
                          {msg.text}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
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

                        {isLatestAssistant && (
                          <div className="pt-1 space-y-2">
                            {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 ? (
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
                    )}
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>
        </div>

        {/* Bottom Composer */}
        <div className="p-4 pt-2 shrink-0">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
            <div className="rounded-2xl bg-white dark:bg-[#1A1B1E] border border-slate-200 dark:border-[#2E3035] focus-within:border-[#1A73E8] dark:focus-within:border-[#A8C7FA] transition-colors p-3 shadow-xs">
              <textarea
                rows={3}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type a prompt..."
                className="w-full bg-transparent text-[13.5px] text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#7E8288] focus:outline-none resize-none leading-relaxed"
              />
              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-400 dark:text-[#9AA0A6]">
                  {model === 'gemini-4-hydrogen' ? 'Hydrogen Flash' : 'Flash Lite'} · Enter to send
                </span>
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStream}
                    title="Stop generation"
                    className="w-8 h-8 rounded-full bg-slate-900 dark:bg-[#ECEEF1] text-white dark:text-[#111214] flex items-center justify-center hover:opacity-90 cursor-pointer shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    title="Send message"
                    className="w-8 h-8 rounded-full bg-[#1A73E8] dark:bg-[#A8C7FA] text-white dark:text-[#062E6F] flex items-center justify-center hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Right Run Settings Sidebar */}
      <AnimatePresence initial={false}>
        {showRunSettings && (
          <motion.aside
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="hidden md:flex w-72 shrink-0 flex-col border-l border-slate-200/80 dark:border-[#26282C] bg-white dark:bg-[#1A1B1E] p-4 space-y-5"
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

            <div className="space-y-1.5 flex-1 flex flex-col">
              <label className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6]">
                System Instructions
              </label>
              <textarea
                rows={6}
                value={systemInstruction}
                onChange={(e) => onChangeSystemInstruction(e.target.value)}
                placeholder="Guide tone, output format, or coding style..."
                className="w-full flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#111214] border border-slate-200 dark:border-[#2E3035] rounded-lg text-slate-900 dark:text-[#ECEEF1] placeholder:text-slate-400 dark:placeholder:text-[#757575] focus:outline-none focus:border-[#1A73E8] dark:focus:border-[#A8C7FA] resize-none leading-relaxed"
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
