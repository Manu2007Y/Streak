import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { checkDbConnection } from './db.js';
import { attachUser, csrfOriginCheck } from './middleware/auth.js';
import { createActivityRouter } from './routes/activity.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { createCommitsRouter } from './routes/commits.js';
import { createEntriesRouter } from './routes/entries.js';
import { createHomeRouter } from './routes/home.js';
import { createLeaderboardsRouter } from './routes/leaderboards.js';
import { createTasksRouter } from './routes/tasks.js';

export interface AppOptions {
  now?: () => Date;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:5173')
    .split(',')
    .map((u) => u.trim().replace(/\/$/, ''));

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());
  app.use(csrfOriginCheck);
  app.use(attachUser);

  const api = Router();
  api.get('/health', async (_req, res) => {
    const dbConnected = await checkDbConnection();
    res.json({
      status: 'ok',
      db: dbConnected ? 'connected' : 'disconnected',
    });
  });

  api.use('/auth', authRouter);
  api.use('/admin', adminRouter);
  api.use('/tasks', createTasksRouter(options.now));
  api.use('/entries', createEntriesRouter(options.now));
  api.use('/commits', createCommitsRouter(options.now));
  api.use('/home', createHomeRouter(options.now));
  api.use('/leaderboards', createLeaderboardsRouter(options.now));
  api.use('/activity', createActivityRouter(options.now));

  // Support both /api/* (production single-origin & Vite proxy) and /* (direct/tests)
  app.use('/api', api);
  app.use('/', api);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), '../frontend/dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
