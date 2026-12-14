import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface FormattedMessageProps {
  text: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F9F9F9] dark:bg-[#171717] overflow-hidden">
      <div className="px-3.5 py-2 bg-[#EFEFEF]/80 dark:bg-[#242424] border-b border-black/5 dark:border-white/10 flex items-center justify-between text-xs text-slate-600 dark:text-[#B4B4B4]">
        <span className="font-mono text-[11px]">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] font-mono leading-[1.6] text-slate-800 dark:text-[#ECECEC]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+\]\(https?:\/\/[^)]+\)|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.1] text-slate-900 dark:text-[#ECECEC] font-mono text-[13px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-950 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('[') && token.includes('](')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      parts.push(
        <a
          key={key++}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0B57D0] dark:text-[#8AB4F8] underline underline-offset-2 hover:opacity-80"
        >
          {label}
        </a>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderProseSegment(segment: string, baseKey: string): React.ReactNode[] {
  const lines = segment.split('\n');
  const blocks: React.ReactNode[] = [];
  let ulBuffer: string[] = [];
  let olBuffer: string[] = [];
  let quoteBuffer: string[] = [];

  const flushUl = (k: string) => {
    if (ulBuffer.length === 0) return;
    blocks.push(
      <ul
        key={`${baseKey}_ul_${k}`}
        className="space-y-1.5 pl-5 list-disc marker:text-slate-400 dark:marker:text-[#8E8E8E]"
      >
        {ulBuffer.map((item, idx) => (
          <li key={idx} className="leading-[1.7] pl-0.5">
            {renderInline(item)}
          </li>
        ))}
      </ul>,
    );
    ulBuffer = [];
  };

  const flushOl = (k: string) => {
    if (olBuffer.length === 0) return;
    blocks.push(
      <ol
        key={`${baseKey}_ol_${k}`}
        className="space-y-1.5 pl-5 list-decimal marker:text-slate-500 dark:marker:text-[#9A9A9A] marker:font-medium"
      >
        {olBuffer.map((item, idx) => (
          <li key={idx} className="leading-[1.7] pl-0.5">
            {renderInline(item)}
          </li>
        ))}
      </ol>,
    );
    olBuffer = [];
  };

  const flushQuote = (k: string) => {
    if (quoteBuffer.length === 0) return;
    blocks.push(
      <blockquote
        key={`${baseKey}_bq_${k}`}
        className="border-l-2 border-slate-300 dark:border-white/25 pl-3.5 py-0.5 text-slate-600 dark:text-[#B4B4B4] italic space-y-1"
      >
        {quoteBuffer.map((q, idx) => (
          <p key={idx} className="leading-[1.65]">
            {renderInline(q)}
          </p>
        ))}
      </blockquote>,
    );
    quoteBuffer = [];
  };

  const flushAll = (k: string) => {
    flushUl(k);
    flushOl(k);
    flushQuote(k);
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushAll(String(i));
      continue;
    }

    // Markdown table detection
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      flushAll(`tbl_${i}`);
      const headers = parseTableRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|')) {
        rows.push(parseTableRow(lines[j]));
        j++;
      }
      blocks.push(
        <div
          key={`${baseKey}_tbl_${i}`}
          className="my-3 overflow-x-auto rounded-xl border border-black/10 dark:border-white/10"
        >
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead className="bg-black/[0.03] dark:bg-white/[0.05] border-b border-black/10 dark:border-white/10">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-3.5 py-2 font-semibold text-slate-900 dark:text-white"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/5">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3.5 py-2 text-slate-700 dark:text-[#D1D1D1] align-top"
                    >
                      {renderInline(row[cIdx] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      i = j - 1;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushAll(`hr_${i}`);
      blocks.push(
        <hr
          key={`${baseKey}_hr_${i}`}
          className="my-4 border-black/10 dark:border-white/10"
        />,
      );
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushUl(`q_${i}`);
      flushOl(`q_${i}`);
      quoteBuffer.push(trimmed.slice(2));
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      flushOl(`ul_${i}`);
      flushQuote(`ul_${i}`);
      ulBuffer.push(trimmed.slice(2));
      continue;
    }

    const olMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (olMatch) {
      flushUl(`ol_${i}`);
      flushQuote(`ol_${i}`);
      olBuffer.push(olMatch[2]);
      continue;
    }

    flushAll(String(i));

    if (trimmed.startsWith('#### ')) {
      blocks.push(
        <h5
          key={`${baseKey}_${i}`}
          className="text-[14px] font-semibold text-slate-900 dark:text-white pt-2"
        >
          {renderInline(trimmed.slice(5))}
        </h5>,
      );
    } else if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={`${baseKey}_${i}`}
          className="text-[15px] font-semibold text-slate-950 dark:text-white pt-2.5"
        >
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={`${baseKey}_${i}`}
          className="text-[16px] font-semibold text-slate-950 dark:text-white pt-3"
        >
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
    } else if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2
          key={`${baseKey}_${i}`}
          className="text-[18px] font-semibold text-slate-950 dark:text-white pt-3"
        >
          {renderInline(trimmed.slice(2))}
        </h2>,
      );
    } else {
      blocks.push(
        <p key={`${baseKey}_${i}`} className="leading-[1.7]">
          {renderInline(trimmed)}
        </p>,
      );
    }
  }

  flushAll('end');
  return blocks;
}

export default function FormattedMessage({ text }: FormattedMessageProps) {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let segmentIdx = 0;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      const prose = text.slice(lastIdx, match.index);
      nodes.push(...renderProseSegment(prose, `seg_${segmentIdx++}`));
    }
    nodes.push(
      <CodeBlock
        key={`code_${segmentIdx++}`}
        language={match[1] || ''}
        code={match[2].replace(/\n$/, '')}
      />,
    );
    lastIdx = fenceRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(...renderProseSegment(text.slice(lastIdx), `seg_${segmentIdx++}`));
  }

  return (
    <div className="space-y-3 text-[15px] text-slate-800 dark:text-[#ECECEC]">
      {nodes}
    </div>
  );
}
