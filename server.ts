import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleAudit,
  handleBuild,
  handleChat,
  handleHealth,
  handleMedia,
  handlePlan,
  handleSuggestions,
  handleTranscribe,
} from './server/studioHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Serve local Tailwind v4 browser runtime for hermetic live previews
  app.get('/vendor/tailwind-browser.js', (_req: Request, res: Response) => {
    const tailwindPath = path.resolve(
      __dirname,
      'node_modules/@tailwindcss/browser/dist/index.global.js',
    );
    res.type('application/javascript');
    res.sendFile(tailwindPath);
  });

  app.all('/api/health', (req: Request, res: Response) => handleHealth(req, res));
  app.all('/api/studio/build', (req: Request, res: Response) => handleBuild(req, res));
  app.all('/api/studio/chat', (req: Request, res: Response) => handleChat(req, res));
  app.all('/api/studio/plan', (req: Request, res: Response) => handlePlan(req, res));
  app.all('/api/studio/audit', (req: Request, res: Response) => handleAudit(req, res));
  app.all('/api/studio/suggestions', (req: Request, res: Response) => handleSuggestions(req, res));
  app.all('/api/studio/transcribe', (req: Request, res: Response) => handleTranscribe(req, res));
  app.all('/api/studio/media', (req: Request, res: Response) => handleMedia(req, res));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'mpa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          'void 0;',
        );
        res.type('application/javascript');
        res.send(safeCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/preview.html', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'preview.html'));
    });
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AizerStudio server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
