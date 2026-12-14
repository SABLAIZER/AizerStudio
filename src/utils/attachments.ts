import type { ChatAttachment } from '../types/studio';

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB limit per attachment
const MAX_TEXT_CHARS = 80000;

const TEXT_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'md',
  'mdx',
  'txt',
  'css',
  'scss',
  'html',
  'htm',
  'xml',
  'svg',
  'yaml',
  'yml',
  'toml',
  'env',
  'sql',
  'py',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'sh',
  'csv',
]);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/javascript' ||
    file.type === 'application/typescript' ||
    file.type === 'image/svg+xml'
  ) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return TEXT_EXTENSIONS.has(ext);
}

export async function readFileAsAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 4 MB attachment limit.`);
  }

  const isImage = file.type.startsWith('image/') && file.type !== 'image/svg+xml';

  if (isImage) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
      reader.readAsDataURL(file);
    });
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      mimeType: file.type || 'image/png',
      size: file.size,
      isImage: true,
      data: base64,
      previewUrl: dataUrl,
    };
  }

  if (isTextFile(file)) {
    const rawText = await file.text();
    const trimmed =
      rawText.length > MAX_TEXT_CHARS
        ? `${rawText.slice(0, MAX_TEXT_CHARS)}\n\n... (truncated)`
        : rawText;
    return {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      mimeType: file.type || 'text/plain',
      size: file.size,
      isImage: false,
      data: trimmed,
    };
  }

  throw new Error(
    `Unsupported file type for "${file.name}". Attach images (.png, .jpg, .webp) or code/text files.`,
  );
}

export async function readFilesAsAttachments(
  files: FileList | File[],
): Promise<{ attachments: ChatAttachment[]; errors: string[] }> {
  const list = Array.from(files);
  const attachments: ChatAttachment[] = [];
  const errors: string[] = [];

  for (const file of list.slice(0, 6)) {
    try {
      const att = await readFileAsAttachment(file);
      attachments.push(att);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Failed to attach file.');
    }
  }

  return { attachments, errors };
}
