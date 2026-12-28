import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { checkDbConnection } from './db.js';
import { attachUser, csrfOriginCheck } from './middleware/auth.js';
import { createActivityRouter } from './routes/activity.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { createEntriesRouter } from './routes/entries.js';
import { createHomeRouter } from './routes/home.js';
import { createLeaderboardsRouter } from './routes/leaderboards.js';
import { createTasksRouter } from './routes/tasks.js';

export interface AppOptions {
  now?: () => Date;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

  app.use(
    cors({
      origin: process.env.FRONTEND_URL ?? 'http://localhost:5173',
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());
  app.use(csrfOriginCheck);
  app.use(attachUser);

  app.get('/health', async (_req, res) => {
    const dbConnected = await checkDbConnection();
    res.json({
      status: 'ok',
      db: dbConnected ? 'connected' : 'disconnected',
    });
  });

  app.use('/auth', authRouter);
  app.use('/admin', adminRouter);
  app.use('/tasks', createTasksRouter(options.now));
  app.use('/entries', createEntriesRouter(options.now));
  app.use('/home', createHomeRouter(options.now));
  app.use('/leaderboards', createLeaderboardsRouter(options.now));
  app.use('/activity', createActivityRouter(options.now));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
