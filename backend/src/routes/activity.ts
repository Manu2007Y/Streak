import { Router, type Request } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { buildActivityHtmlReport, getUserActivity } from '../services/activity.js';

function resolveTargetUserId(req: Request): { targetUserId: string } | { errorStatus: 403 } {
  const requestedUserId =
    typeof req.query.userId === 'string' && req.query.userId.length > 0
      ? req.query.userId
      : req.user!.id;

  if (requestedUserId !== req.user!.id && req.user!.role !== 'ADMIN') {
    return { errorStatus: 403 };
  }

  return { targetUserId: requestedUserId };
}

export function createActivityRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const resolved = resolveTargetUserId(req);
      if ('errorStatus' in resolved) {
        res.status(403).json({ error: 'You can only view your own activity' });
        return;
      }

      const taskId = typeof req.query.taskId === 'string' && req.query.taskId ? req.query.taskId : undefined;
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;

      const data = await getUserActivity(resolved.targetUserId, now(), { taskId, from, to });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const resolved = resolveTargetUserId(req);
      if ('errorStatus' in resolved) {
        res.status(403).json({ error: 'You can only download your own activity' });
        return;
      }

      const taskId = typeof req.query.taskId === 'string' && req.query.taskId ? req.query.taskId : undefined;
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;

      const [data, targetUser] = await Promise.all([
        getUserActivity(resolved.targetUserId, now(), { taskId, from, to }),
        prisma.user.findUnique({
          where: { id: resolved.targetUserId },
          select: { username: true },
        }),
      ]);

      const html = buildActivityHtmlReport({
        username: targetUser?.username ?? req.user!.username,
        todayAppDate: data.todayAppDate,
        tasks: data.tasks,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="streak-activity-${data.todayAppDate}.html"`,
      );
      res.send(html);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
