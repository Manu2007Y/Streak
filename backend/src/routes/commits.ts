import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { voteOnCommit } from '../services/commitService.js';

const voteSchema = z.object({
  decision: z.enum(['APPROVE', 'DENY']),
});

export function createCommitsRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/pending', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const myMemberships = await prisma.membership.findMany({
        where: { userId, leaveDate: null },
        select: { taskId: true },
      });
      const myTaskIds = myMemberships.map((m) => m.taskId);

      const [pendingForTasks, myCommitsRaw] = await Promise.all([
        myTaskIds.length > 0
          ? prisma.entryCommit.findMany({
              where: {
                status: 'PENDING',
                requesterId: { not: userId },
                membership: { taskId: { in: myTaskIds } },
              },
              orderBy: { createdAt: 'desc' },
              include: {
                requester: { select: { id: true, username: true } },
                membership: {
                  include: {
                    task: { select: { id: true, name: true, type: true, unit: true } },
                  },
                },
                votes: {
                  include: { voter: { select: { id: true, username: true } } },
                },
              },
            })
          : Promise.resolve([]),
        prisma.entryCommit.findMany({
          where: { requesterId: userId },
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            membership: {
              include: {
                task: { select: { id: true, name: true, type: true, unit: true } },
              },
            },
            votes: {
              include: { voter: { select: { id: true, username: true } } },
            },
          },
        }),
      ]);

      const allTaskIds = Array.from(
        new Set([
          ...pendingForTasks.map((c) => c.membership.task.id),
          ...myCommitsRaw.map((c) => c.membership.task.id),
        ]),
      );

      const taskMemberCounts = new Map<string, number>();
      if (allTaskIds.length > 0) {
        const activeMemberships = await prisma.membership.findMany({
          where: { taskId: { in: allTaskIds }, leaveDate: null },
          select: { taskId: true },
        });
        for (const m of activeMemberships) {
          taskMemberCounts.set(m.taskId, (taskMemberCounts.get(m.taskId) ?? 0) + 1);
        }
      }

      const needsMyApproval = pendingForTasks.map((c) => {
        const totalMembers = taskMemberCounts.get(c.membership.task.id) ?? 1;
        const requiredApprovals = Math.max(1, totalMembers - 1);
        const approvalsCount = c.votes.filter((v) => v.decision === 'APPROVE').length;
        const myVote = c.votes.find((v) => v.voterId === userId)?.decision ?? null;
        return {
          id: c.id,
          action: c.action,
          appDate: c.appDate,
          message: c.message,
          payload: c.payload,
          status: c.status,
          createdAt: c.createdAt,
          requester: c.requester,
          task: c.membership.task,
          myVote,
          approvalsCount,
          requiredApprovals,
          votes: c.votes.map((v) => ({
            voterId: v.voter.id,
            username: v.voter.username,
            decision: v.decision,
          })),
        };
      });

      const myCommits = myCommitsRaw.map((c) => {
        const totalMembers = taskMemberCounts.get(c.membership.task.id) ?? 1;
        const requiredApprovals = Math.max(0, totalMembers - 1);
        const approvalsCount = c.votes.filter((v) => v.decision === 'APPROVE').length;
        return {
          id: c.id,
          action: c.action,
          appDate: c.appDate,
          message: c.message,
          payload: c.payload,
          status: c.status,
          targetEntryId: c.targetEntryId,
          createdAt: c.createdAt,
          resolvedAt: c.resolvedAt,
          task: c.membership.task,
          approvalsCount,
          requiredApprovals,
          votes: c.votes.map((v) => ({
            voterId: v.voter.id,
            username: v.voter.username,
            decision: v.decision,
          })),
        };
      });

      res.json({ needsMyApproval, myCommits });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/vote', async (req, res, next) => {
    try {
      const parsed = voteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Decision must be APPROVE or DENY' });
        return;
      }

      const result = await voteOnCommit(
        String(req.params.id),
        req.user!.id,
        parsed.data.decision,
        now(),
      );
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof Error && 'status' in err && typeof err.status === 'number') {
        res.status(err.status).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const commitId = String(req.params.id);
      const existing = await prisma.entryCommit.findUnique({ where: { id: commitId } });
      if (!existing) {
        res.status(404).json({ error: 'Commit request not found' });
        return;
      }
      if (existing.requesterId !== req.user!.id) {
        res.status(403).json({ error: 'You can only cancel your own commit requests' });
        return;
      }
      if (existing.status !== 'PENDING') {
        res.status(400).json({ error: 'Only pending commit requests can be cancelled' });
        return;
      }

      await prisma.entryCommit.update({
        where: { id: commitId },
        data: { status: 'CANCELLED', resolvedAt: now() },
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
