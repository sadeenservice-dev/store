import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './src/server/app.ts';
import { getDb } from './src/server/db.ts';
import { startDemoCleanupJob } from './src/server/demoRepository.ts';
import { getServerEnv } from './src/server/env.ts';

async function startServer() {
  const env = getServerEnv();
  const port = env.PORT;
  const isProd = env.NODE_ENV === 'production';

  const db = getDb();
  startDemoCleanupJob(db);
  const app = createApiApp(db);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(503).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'ORBIA server listening',
        url: `http://0.0.0.0:${port}`,
        env: env.NODE_ENV,
      })
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start ORBIA server:', err);
  process.exit(1);
});
