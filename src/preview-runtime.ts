import '@tailwindcss/browser';
import React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as LucideIcons from 'lucide-react';
import { transform } from 'sucrase';

interface VirtualFile {
  path: string;
  content: string;
}

interface PreviewErrorBoundaryProps {
  children?: React.ReactNode;
  onError: (err: Error) => void;
}

interface PreviewErrorBoundaryState {
  error: Error | null;
}

class PreviewErrorBoundary extends React.Component<
  PreviewErrorBoundaryProps,
  PreviewErrorBoundaryState
> {
  constructor(props: PreviewErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): PreviewErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error);
  }

  render() {
    if (this.state.error) {
      return React.createElement(
        'div',
        {
          style: {
            padding: '24px',
            fontFamily: 'system-ui, sans-serif',
            backgroundColor: '#fef2f2',
            color: '#991b1b',
            minHeight: '100vh',
          },
        },
        React.createElement(
          'div',
          {
            style: {
              maxWidth: '640px',
              margin: '0 auto',
              background: '#ffffff',
              border: '1px solid #fecaca',
              borderRadius: '10px',
              padding: '20px',
            },
          },
          React.createElement(
            'h2',
            { style: { margin: '0 0 8px 0', fontSize: '16px', fontWeight: 600 } },
            'Runtime Render Error',
          ),
          React.createElement(
            'pre',
            {
              style: {
                margin: 0,
                fontSize: '12px',
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontFamily: 'ui-monospace, monospace',
              },
            },
            this.state.error.message,
          ),
        ),
      );
    }
    return this.props.children;
  }
}

function postToParent(type: string, payload: Record<string, unknown> = {}) {
  try {
    window.parent.postMessage(
      { source: 'buildstudio-preview', type, ...payload },
      '*',
    );
  } catch {
    // Ignore cross-frame messaging errors
  }
}

// Intercept console output so the studio console drawer displays live logs
(['log', 'warn', 'error'] as const).forEach((level) => {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    original(...args);
    const text = args
      .map((arg) => {
        if (arg instanceof Error) return arg.message;
        if (typeof arg === 'string') return arg;
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      })
      .join(' ');
    postToParent('console', { level, text, timestamp: Date.now() });
  };
});

window.addEventListener('error', (event) => {
  postToParent('runtime-error', {
    message: event.error?.message || event.message || 'Uncaught script error',
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason =
    event.reason instanceof Error ? event.reason.message : String(event.reason);
  postToParent('runtime-error', {
    message: `Unhandled promise rejection: ${reason}`,
  });
});

function normalizePath(rawPath: string): string {
  const clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts: string[] = [];
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

function resolveModulePath(
  specifier: string,
  fromFile: string,
  fileMap: Map<string, string>,
): string | null {
  let base = '';
  if (specifier.startsWith('@/')) {
    const sub = specifier.slice(2);
    base = fileMap.has(normalizePath(`src/${sub}`)) ? `src/${sub}` : sub;
  } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const dirParts = normalizePath(fromFile).split('/');
    dirParts.pop();
    base = normalizePath([...dirParts, specifier].join('/'));
  } else {
    base = normalizePath(specifier);
  }

  const candidates = [
    base,
    `${base}.tsx`,
    `${base}.ts`,
    `${base}.jsx`,
    `${base}.js`,
    `${base}/index.tsx`,
    `${base}/index.ts`,
    `${base}/index.jsx`,
    `${base}/index.js`,
  ];

  for (const candidate of candidates) {
    if (fileMap.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

let activeRoot: ReactDOMClient.Root | null = null;

function renderCompileError(title: string, detail: string) {
  const container = document.getElementById('preview-root');
  if (!container) return;
  if (!activeRoot) {
    activeRoot = ReactDOMClient.createRoot(container);
  }
  activeRoot.render(
    React.createElement(
      'div',
      {
        style: {
          padding: '24px',
          fontFamily: 'system-ui, sans-serif',
          backgroundColor: '#fef2f2',
          color: '#991b1b',
          minHeight: '100vh',
        },
      },
      React.createElement(
        'div',
        {
          style: {
            maxWidth: '680px',
            margin: '0 auto',
            background: '#ffffff',
            border: '1px solid #fecaca',
            borderRadius: '10px',
            padding: '20px',
          },
        },
        React.createElement(
          'h2',
          { style: { margin: '0 0 8px 0', fontSize: '15px', fontWeight: 600 } },
          title,
        ),
        React.createElement(
          'pre',
          {
            style: {
              margin: 0,
              fontSize: '12px',
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontFamily: 'ui-monospace, monospace',
            },
          },
          detail,
        ),
      ),
    ),
  );
}

function executeVirtualProject(files: VirtualFile[]) {
  const fileMap = new Map<string, string>();
  const cssChunks: string[] = [];

  for (const file of files) {
    const norm = normalizePath(file.path);
    fileMap.set(norm, file.content);
    if (norm.endsWith('.css')) {
      const cleaned = file.content.replace(/@import\s+["']tailwindcss["'];?/g, '');
      cssChunks.push(`/* ${norm} */\n${cleaned}`);
    }
  }

  const styleEl = document.getElementById('studio-user-styles');
  if (styleEl) {
    styleEl.textContent = cssChunks.join('\n\n');
  }

  const entryCandidates = ['src/App.tsx', 'App.tsx', 'src/App.jsx', 'App.jsx'];
  const entryPath = entryCandidates.find((p) => fileMap.has(p));

  if (!entryPath) {
    renderCompileError(
      'Missing Entry Component',
      'Could not find src/App.tsx or App.tsx in this project.',
    );
    postToParent('runtime-error', {
      message: 'Missing entry file src/App.tsx',
    });
    return;
  }

  const moduleCache = new Map<string, { exports: Record<string, unknown> }>();

  const loadModule = (modulePath: string): Record<string, unknown> => {
    const cached = moduleCache.get(modulePath);
    if (cached) {
      return cached.exports;
    }

    const source = fileMap.get(modulePath);
    if (source === undefined) {
      throw new Error(`Module not found: ${modulePath}`);
    }

    if (modulePath.endsWith('.json')) {
      const parsed = JSON.parse(source);
      const mod = { exports: { default: parsed, ...parsed } };
      moduleCache.set(modulePath, mod);
      return mod.exports;
    }

    if (modulePath.endsWith('.css')) {
      const mod = { exports: {} };
      moduleCache.set(modulePath, mod);
      return mod.exports;
    }

    const mod: { exports: Record<string, unknown> } = { exports: {} };
    moduleCache.set(modulePath, mod);

    let compiledCode = '';
    try {
      const result = transform(source, {
        transforms: ['typescript', 'jsx', 'imports'],
        jsxRuntime: 'classic',
        production: false,
      });
      compiledCode = result.code;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Syntax error in ${modulePath}: ${msg}`);
    }

    const localRequire = (specifier: string): unknown => {
      if (specifier === 'react') {
        return { ...React, default: React, __esModule: true };
      }
      if (specifier === 'react-dom') {
        return { ...ReactDOM, default: ReactDOM, __esModule: true };
      }
      if (specifier === 'react-dom/client') {
        return { ...ReactDOMClient, default: ReactDOMClient, __esModule: true };
      }
      if (specifier === 'lucide-react') {
        return { ...LucideIcons, __esModule: true };
      }

      if (specifier.endsWith('.css')) {
        return {};
      }

      const resolved = resolveModulePath(specifier, modulePath, fileMap);
      if (!resolved) {
        throw new Error(`Cannot resolve import "${specifier}" from "${modulePath}"`);
      }
      return loadModule(resolved);
    };

    try {
      const fn = new Function(
        'require',
        'module',
        'exports',
        'React',
        compiledCode,
      );
      fn(localRequire, mod, mod.exports, React);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Error executing ${modulePath}: ${msg}`);
    }

    return mod.exports;
  };

  try {
    const entryExports = loadModule(entryPath);
    const AppComponent = (entryExports.default ||
      entryExports.App) as React.ComponentType | undefined;

    if (!AppComponent) {
      throw new Error(`${entryPath} must have a default export React component.`);
    }

    const container = document.getElementById('preview-root');
    if (!container) return;

    if (!activeRoot) {
      activeRoot = ReactDOMClient.createRoot(container);
    }

    activeRoot.render(
      React.createElement(
        PreviewErrorBoundary,
        {
          key: Date.now(),
          onError: (err) => {
            postToParent('runtime-error', { message: err.message });
          },
        },
        React.createElement(AppComponent),
      ),
    );
    postToParent('ready', {});
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    renderCompileError('Build & Preview Error', message);
    postToParent('runtime-error', { message });
  }
}

let inspectMode = false;
let inspectBoxEl: HTMLDivElement | null = null;
let inspectLabelEl: HTMLDivElement | null = null;

function ensureInspectOverlay() {
  if (!inspectBoxEl) {
    inspectBoxEl = document.createElement('div');
    inspectBoxEl.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #1A73E8;background:rgba(26,115,232,0.08);border-radius:4px;display:none;transition:all 60ms ease-out;';
    document.body.appendChild(inspectBoxEl);
  }
  if (!inspectLabelEl) {
    inspectLabelEl = document.createElement('div');
    inspectLabelEl.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483647;background:#1A73E8;color:#ffffff;font:500 11px/1.2 ui-monospace,SFMono-Regular,monospace;padding:3px 7px;border-radius:4px;display:none;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);';
    document.body.appendChild(inspectLabelEl);
  }
}

function hideInspectOverlay() {
  if (inspectBoxEl) inspectBoxEl.style.display = 'none';
  if (inspectLabelEl) inspectLabelEl.style.display = 'none';
}

function setInspectMode(enabled: boolean) {
  inspectMode = enabled;
  document.body.style.cursor = enabled ? 'crosshair' : '';
  if (enabled) {
    ensureInspectOverlay();
  } else {
    hideInspectOverlay();
  }
}

function describeElement(el: HTMLElement): {
  tag: string;
  text: string;
  classes: string;
  id: string;
  ariaLabel: string;
} {
  const tag = el.tagName.toLowerCase();
  const rawText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const text = rawText.length > 60 ? `${rawText.slice(0, 60)}...` : rawText;
  const classes = typeof el.className === 'string' ? el.className.trim() : '';
  const id = el.id || '';
  const ariaLabel = el.getAttribute('aria-label') || '';
  return { tag, text, classes, id, ariaLabel };
}

document.addEventListener(
  'mousemove',
  (e: MouseEvent) => {
    if (!inspectMode) return;
    const root = document.getElementById('preview-root');
    const target = e.target as HTMLElement | null;
    if (!target || !root || !root.contains(target) || target === root) {
      hideInspectOverlay();
      return;
    }
    ensureInspectOverlay();
    const rect = target.getBoundingClientRect();
    if (inspectBoxEl) {
      inspectBoxEl.style.display = 'block';
      inspectBoxEl.style.left = `${rect.left}px`;
      inspectBoxEl.style.top = `${rect.top}px`;
      inspectBoxEl.style.width = `${rect.width}px`;
      inspectBoxEl.style.height = `${rect.height}px`;
    }
    if (inspectLabelEl) {
      const info = describeElement(target);
      const snippet = info.text ? ` "${info.text.slice(0, 24)}"` : '';
      inspectLabelEl.textContent = `<${info.tag}>${snippet}`;
      inspectLabelEl.style.display = 'block';
      const labelTop = rect.top > 26 ? rect.top - 24 : rect.bottom + 4;
      inspectLabelEl.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - 180))}px`;
      inspectLabelEl.style.top = `${Math.max(4, labelTop)}px`;
    }
  },
  true,
);

document.addEventListener(
  'click',
  (e: MouseEvent) => {
    if (!inspectMode) return;
    const root = document.getElementById('preview-root');
    const target = e.target as HTMLElement | null;
    if (!target || !root || !root.contains(target) || target === root) return;
    e.preventDefault();
    e.stopPropagation();
    const info = describeElement(target);
    setInspectMode(false);
    postToParent('element-selected', info);
  },
  true,
);

window.addEventListener('message', (event: MessageEvent) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'render-project' && Array.isArray(data.files)) {
    executeVirtualProject(data.files as VirtualFile[]);
  } else if (data.type === 'set-inspect-mode') {
    setInspectMode(Boolean(data.enabled));
  }
});

postToParent('mounted', {});
