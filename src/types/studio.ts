export interface VirtualFile {
  path: string;
  content: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  status: 'pending' | 'done';
}

export interface FileChangeLog {
  path: string;
  action: 'created' | 'edited' | 'updated' | 'deleted';
  lineCount?: number;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  isImage: boolean;
  /** Base64 data (without data: prefix) for images, or UTF-8 text content for text/code files */
  data: string;
  /** Preview object/data URL for rendering image thumbnails in UI */
  previewUrl?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  platform?: string;
}

export interface GeneratedMedia {
  id: string;
  kind: 'image' | 'video';
  url: string;
  mimeType: string;
  prompt?: string;
  aspectRatio?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  attachments?: ChatAttachment[];
  generatedMedia?: GeneratedMedia[];
  mediaStatus?: string;
  sources?: GroundingSource[];
  searchQueries?: string[];
  searchStatus?: string;
  fileChanges?: FileChangeLog[];
  tasksSnapshot?: ProjectTask[];
  checkpointFiles?: VirtualFile[];
  followUpSuggestions?: string[];
  thinkingMs?: number;
  isStreaming?: boolean;
  error?: string;
}

export type WorkspaceViewMode = 'preview' | 'split' | 'code';

export interface Project {
  id: string;
  kind?: 'project' | 'chat';
  name: string;
  goal: string;
  updatedAt: number;
  files: VirtualFile[];
  tasks: ProjectTask[];
  chatHistory: ChatMessage[];
  systemInstruction: string;
}

export type ModelId = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
export type ThinkingLevelOption = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error';
  text: string;
  timestamp: number;
}

export interface AuditFinding {
  area: string;
  status: string;
  detail: string;
  fixPrompt: string;
}

export interface AuditReport {
  summary: string;
  isReadyToShip: boolean;
  findings: AuditFinding[];
}
