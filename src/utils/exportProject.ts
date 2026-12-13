import JSZip from 'jszip';
import type { Project } from '../types/studio';

export async function exportProjectAsZip(project: Project): Promise<void> {
  const zip = new JSZip();
  const safeSlug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'buildstudio-project';

  const hasPackageJson = project.files.some((f) => f.path === 'package.json');
  const hasIndexHtml = project.files.some((f) => f.path === 'index.html');
  const hasMainTsx = project.files.some((f) => f.path === 'src/main.tsx');

  if (!hasPackageJson) {
    zip.file(
      'package.json',
      JSON.stringify(
        {
          name: safeSlug,
          private: true,
          version: '0.1.0',
          type: 'module',
          scripts: {
            dev: 'vite',
            build: 'vite build',
            preview: 'vite preview',
          },
          dependencies: {
            'lucide-react': '^0.546.0',
            react: '^19.0.1',
            'react-dom': '^19.0.1',
          },
          devDependencies: {
            '@tailwindcss/vite': '^4.3.3',
            '@vitejs/plugin-react': '^6.1.1',
            '@types/react': '^19.0.0',
            '@types/react-dom': '^19.0.0',
            tailwindcss: '^4.3.3',
            typescript: '^5.7.0',
            vite: '^6.0.0',
          },
        },
        null,
        2,
      ),
    );
  }

  if (!hasIndexHtml) {
    zip.file(
      'index.html',
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${project.name}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    );
  }

  if (!hasMainTsx) {
    const hasStylesCss = project.files.some((f) => f.path === 'src/styles.css');
    zip.file(
      'src/main.tsx',
      `import { createRoot } from 'react-dom/client';
import App from './App';
${hasStylesCss ? "import './styles.css';\n" : ''}
createRoot(document.getElementById('root')!).render(<App />);
`,
    );
  }

  for (const file of project.files) {
    zip.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeSlug}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportProjectAsHtml(project: Project): void {
  const safeSlug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'buildstudio-project';

  const serializedFiles = JSON.stringify(project.files).replace(/<\/script>/gi, '<\\/script>');
  const cssContent = project.files
    .filter((f) => f.path.endsWith('.css'))
    .map((f) => f.content.replace(/@import\s+["']tailwindcss["'];?/g, ''))
    .join('\n\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${project.name.replace(/</g, '&lt;')}</title>
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    <style>${cssContent}</style>
  </head>
  <body class="bg-white text-slate-900 antialiased">
    <div id="root"></div>
    <script type="module">
      import React from 'https://esm.sh/react@19';
      import * as ReactDOM from 'https://esm.sh/react-dom@19';
      import * as ReactDOMClient from 'https://esm.sh/react-dom@19/client';
      import * as LucideIcons from 'https://esm.sh/lucide-react@0.546.0?deps=react@19';
      import { transform } from 'https://esm.sh/sucrase@3.35.0';

      const files = ${serializedFiles};
      const fileMap = new Map(files.map(f => [f.path.replace(/^\\/+/, ''), f.content]));
      const cache = new Map();
      const norm = (p) => {
        const out = [];
        for (const seg of p.replace(/\\\\/g, '/').replace(/^\\/+/, '').split('/')) {
          if (!seg || seg === '.') continue;
          if (seg === '..') out.pop();
          else out.push(seg);
        }
        return out.join('/');
      };
      const resolvePath = (spec, from) => {
        const base = spec.startsWith('@/')
          ? (fileMap.has(norm('src/' + spec.slice(2))) ? 'src/' + spec.slice(2) : spec.slice(2))
          : (spec.startsWith('./') || spec.startsWith('../'))
            ? norm([...norm(from).split('/').slice(0, -1), spec].join('/'))
            : norm(spec);
        for (const c of [base, base+'.tsx', base+'.ts', base+'.jsx', base+'.js', base+'/index.tsx', base+'/index.ts']) {
          if (fileMap.has(c)) return c;
        }
        return null;
      };
      const load = (modPath) => {
        if (cache.has(modPath)) return cache.get(modPath).exports;
        const src = fileMap.get(modPath);
        if (src === undefined) throw new Error('Missing ' + modPath);
        if (modPath.endsWith('.json')) {
          const parsed = JSON.parse(src);
          const m = { exports: { default: parsed, ...parsed } };
          cache.set(modPath, m);
          return m.exports;
        }
        if (modPath.endsWith('.css')) {
          const m = { exports: {} };
          cache.set(modPath, m);
          return m.exports;
        }
        const m = { exports: {} };
        cache.set(modPath, m);
        const compiled = transform(src, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'classic' }).code;
        const req = (spec) => {
          if (spec === 'react') return { ...React, default: React, __esModule: true };
          if (spec === 'react-dom') return { ...ReactDOM, default: ReactDOM, __esModule: true };
          if (spec === 'react-dom/client') return { ...ReactDOMClient, default: ReactDOMClient, __esModule: true };
          if (spec === 'lucide-react') return { ...LucideIcons, __esModule: true };
          if (spec.endsWith('.css')) return {};
          const resolved = resolvePath(spec, modPath);
          if (!resolved) throw new Error('Cannot resolve ' + spec);
          return load(resolved);
        };
        new Function('require', 'module', 'exports', 'React', compiled)(req, m, m.exports, React);
        return m.exports;
      };
      const entry = ['src/App.tsx', 'App.tsx', 'src/App.jsx', 'App.jsx'].find(p => fileMap.has(p));
      const AppComp = load(entry).default;
      ReactDOMClient.createRoot(document.getElementById('root')).render(React.createElement(AppComp));
    </script>
  </body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeSlug}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
