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
    <div className="my-2 rounded-xl border border-slate-200 dark:border-[#333537] bg-slate-50 dark:bg-[#18191B] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-slate-200/80 dark:border-[#2C2D30] flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9AA0A6]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#E3E3E3] cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-600 dark:text-[#81C995]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-slate-800 dark:text-[#E3E3E3]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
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
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-200/80 dark:bg-[#2E3033] text-slate-900 dark:text-[#E3E3E3] font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-[#F1F3F4]">
          {token.slice(2, -2)}
        </strong>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts;
}

function renderProseSegment(segment: string, baseKey: string): React.ReactNode[] {
  const lines = segment.split('\n');
  const blocks: React.ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listBuffer.length === 0) return;
    blocks.push(
      <ul
        key={`${baseKey}_ul_${keyPrefix}`}
        className="space-y-1.5 pl-4 list-disc marker:text-slate-400 dark:marker:text-[#8E918F]"
      >
        {listBuffer.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>,
    );
    listBuffer = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(String(index));
      return;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listBuffer.push(trimmed.slice(2));
      return;
    }

    flushList(String(index));

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={`${baseKey}_${index}`}
          className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F4] pt-1"
        >
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={`${baseKey}_${index}`}
          className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F4] pt-1"
        >
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
    } else {
      blocks.push(
        <p key={`${baseKey}_${index}`} className="leading-relaxed">
          {renderInline(trimmed)}
        </p>,
      );
    }
  });

  flushList('end');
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
    <div className="space-y-2.5 text-[13.5px] text-slate-700 dark:text-[#C4C7C5]">
      {nodes}
    </div>
  );
}
