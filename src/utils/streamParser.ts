import type { FileChangeLog, ProjectTask, VirtualFile } from '../types/studio';

export interface ParsedStreamOutput {
  displayText: string;
  activeWritingPath: string | null;
  activeWritingFile: VirtualFile | null;
  completedFiles: VirtualFile[];
  deletedPaths: string[];
  updatedTasks: ProjectTask[] | null;
  projectMeta: { name?: string; goal?: string } | null;
  suggestions: string[];
}

export function parseBuilderStream(rawText: string): ParsedStreamOutput {
  const completedFiles: VirtualFile[] = [];
  const deletedPaths: string[] = [];
  let updatedTasks: ProjectTask[] | null = null;
  let projectMeta: { name?: string; goal?: string } | null = null;
  let suggestions: string[] = [];
  let activeWritingPath: string | null = null;
  let activeWritingFile: VirtualFile | null = null;

  // Extract project metadata block
  let workingText = rawText.replace(
    /<<<META>>>\s*([\s\S]*?)<<<END_META>>>/g,
    (_match, jsonBlock: string) => {
      try {
        const parsed = JSON.parse(jsonBlock.trim());
        if (parsed && typeof parsed === 'object') {
          projectMeta = {
            name: typeof parsed.name === 'string' ? parsed.name.trim() : undefined,
            goal: typeof parsed.goal === 'string' ? parsed.goal.trim() : undefined,
          };
        }
      } catch {
        // Ignore malformed JSON
      }
      return '';
    },
  );

  // Extract complete file blocks
  workingText = workingText.replace(
    /<<<FILE\s+path="([^"]+)">>>\r?\n([\s\S]*?)<<<END_FILE>>>/g,
    (_match, filePath: string, code: string) => {
      const cleanPath = filePath.trim().replace(/^\/+/, '');
      completedFiles.push({
        path: cleanPath,
        content: code.replace(/\r\n/g, '\n').trimEnd() + '\n',
      });
      return '';
    },
  );

  // Extract delete blocks
  workingText = workingText.replace(
    /<<<DELETE\s+path="([^"]+)">>>/g,
    (_match, filePath: string) => {
      deletedPaths.push(filePath.trim().replace(/^\/+/, ''));
      return '';
    },
  );

  // Extract task list blocks
  workingText = workingText.replace(
    /<<<TASKS>>>\s*([\s\S]*?)<<<END_TASKS>>>/g,
    (_match, jsonBlock: string) => {
      try {
        const parsed = JSON.parse(jsonBlock.trim());
        if (Array.isArray(parsed)) {
          updatedTasks = parsed
            .filter((item) => item && typeof item.title === 'string')
            .map((item, idx) => ({
              id: String(item.id || `t${idx + 1}`),
              title: String(item.title),
              status: item.status === 'done' ? 'done' : 'pending',
            }));
        }
      } catch {
        // Ignore malformed partial JSON until complete
      }
      return '';
    },
  );

  // Extract follow-up suggestion blocks
  workingText = workingText.replace(
    /<<<SUGGESTIONS>>>\s*([\s\S]*?)<<<END_SUGGESTIONS>>>/g,
    (_match, jsonBlock: string) => {
      try {
        const parsed = JSON.parse(jsonBlock.trim());
        if (Array.isArray(parsed)) {
          suggestions = parsed
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 4);
        }
      } catch {
        // Ignore malformed JSON until complete
      }
      return '';
    },
  );

  // Detect any in-progress file, meta, tasks, or suggestions block at the tail of the stream
  const openFileMatch = workingText.match(
    /<<<FILE\s+path="([^"]+)">>>(?:\r?\n([\s\S]*))?$/,
  );
  if (openFileMatch) {
    activeWritingPath = openFileMatch[1].trim().replace(/^\/+/, '');
    activeWritingFile = {
      path: activeWritingPath,
      content: (openFileMatch[2] || '').replace(/\r\n/g, '\n'),
    };
    workingText = workingText.slice(0, openFileMatch.index);
  }

  const openMetaIdx = workingText.indexOf('<<<META>>>');
  if (openMetaIdx !== -1) {
    workingText = workingText.slice(0, openMetaIdx);
  }

  const openTasksIdx = workingText.indexOf('<<<TASKS>>>');
  if (openTasksIdx !== -1) {
    workingText = workingText.slice(0, openTasksIdx);
  }

  const openSuggestionsIdx = workingText.indexOf('<<<SUGGESTIONS>>>');
  if (openSuggestionsIdx !== -1) {
    workingText = workingText.slice(0, openSuggestionsIdx);
  }

  // Strip partial opening markers like "<<<FI" at the very end while streaming
  workingText = workingText.replace(/<<<[A-Z_]*(\s+path="[^"]*)?$/, '');

  return {
    displayText: workingText.replace(/\n{3,}/g, '\n\n').trim(),
    activeWritingPath,
    activeWritingFile,
    completedFiles,
    deletedPaths,
    updatedTasks,
    projectMeta,
    suggestions,
  };
}

export function applyParsedFiles(
  existingFiles: VirtualFile[],
  completedFiles: VirtualFile[],
  deletedPaths: string[],
): { nextFiles: VirtualFile[]; changes: FileChangeLog[] } {
  const fileMap = new Map<string, string>();
  for (const f of existingFiles) {
    fileMap.set(f.path, f.content);
  }

  const changes: FileChangeLog[] = [];
  const seen = new Set<string>();

  for (const del of deletedPaths) {
    if (fileMap.has(del)) {
      fileMap.delete(del);
      if (!seen.has(`del:${del}`)) {
        changes.push({ path: del, action: 'deleted' });
        seen.add(`del:${del}`);
      }
    }
  }

  for (const updated of completedFiles) {
    const existed = fileMap.has(updated.path);
    const isStarterPlaceholder =
      updated.path === 'src/App.tsx' &&
      existingFiles.length === 1 &&
      (fileMap.get(updated.path) || '').includes('Building project...');
    fileMap.set(updated.path, updated.content);
    const lineCount = updated.content.split('\n').length;
    if (!seen.has(`upd:${updated.path}`)) {
      changes.push({
        path: updated.path,
        action: !existed || isStarterPlaceholder ? 'created' : 'edited',
        lineCount,
      });
      seen.add(`upd:${updated.path}`);
    }
  }

  const nextFiles = Array.from(fileMap.entries())
    .map(([path, content]) => ({ path, content }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return { nextFiles, changes };
}
