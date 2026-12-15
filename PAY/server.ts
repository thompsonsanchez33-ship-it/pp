import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  next();
});

app.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).json({ ok: true });
});

if (fs.existsSync(distDir)) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    '/src/assets',
    express.static(path.join(distDir, 'src/assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    express.static(distDir, {
      index: false,
    })
  );
}

app.get('*', (_req: Request, res: Response) => {
  if (!fs.existsSync(indexHtmlPath)) {
    res
      .status(503)
      .send('Production build not found. Run "npm run build" before starting the server.');
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(indexHtmlPath);
});

app.listen(port, '0.0.0.0', () => {
  console.log(`PayFlow production server listening on http://0.0.0.0:${port}`);
});
