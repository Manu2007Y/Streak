import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { recomputeQuestionPoints, syncAfterPastEdit } from './entryMutator.js';

export interface CommitPayload {
  appDate: string;
  questionNumber?: number | null;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status?: 'OPTIMAL' | 'SOLVED' | null;
  notes?: string | null;
  imageData?: string | null;
  minutes?: number | null;
  count?: number | null;
  before?: Record<string, unknown> | null;
}

export async function applyApprovedCommit(
  commitId: string,
  currentNow: Date,
): Promise<void> {
  const commit = await prisma.entryCommit.findUnique({
    where: { id: commitId },
    include: {
      membership: {
        include: { task: true },
      },
    },
  });

  if (!commit) {
    throw new Error('Commit not found');
  }

  const payload = commit.payload as unknown as CommitPayload;
  const { membership } = commit;
  const task = membership.task;
  const affectedDates = [commit.appDate];
  if (payload.appDate && payload.appDate !== commit.appDate) {
    affectedDates.push(payload.appDate);
  }

  await prisma.$transaction(async (tx) => {
    if (commit.action === 'CREATE') {
      const created = await tx.entry.create({
        data: {
          membershipId: membership.id,
          appDate: payload.appDate ?? commit.appDate,
          questionNumber: payload.questionNumber ?? null,
          difficulty: payload.difficulty ?? null,
          status: payload.status ?? null,
          notes: payload.notes ?? null,
          imageData: payload.imageData ?? null,
          minutes: payload.minutes ?? null,
          count: payload.count ?? null,
          pointsAwarded: 0,
        },
      });
      if (task.type === 'DSA' && created.questionNumber != null) {
        await recomputeQuestionPoints(
          tx,
          membership.userId,
          task.id,
          created.questionNumber,
        );
      }
    } else if (commit.action === 'UPDATE' && commit.targetEntryId) {
      const existing = await tx.entry.findUnique({
        where: { id: commit.targetEntryId },
      });
      if (existing) {
        if (existing.appDate !== (payload.appDate ?? commit.appDate)) {
          affectedDates.push(existing.appDate);
        }
        const updated = await tx.entry.update({
          where: { id: existing.id },
          data: {
            appDate: payload.appDate ?? existing.appDate,
            ...(task.type === 'DSA'
              ? {
                  questionNumber: payload.questionNumber ?? existing.questionNumber,
                  difficulty: payload.difficulty ?? existing.difficulty,
                  status: payload.status ?? existing.status,
                  notes: payload.notes !== undefined ? payload.notes : existing.notes,
                  imageData:
                    payload.imageData !== undefined ? payload.imageData : existing.imageData,
                }
              : task.type === 'NUMBER'
                ? {
                    count: payload.count ?? existing.count,
                    notes: payload.notes !== undefined ? payload.notes : existing.notes,
                  }
                : {
                    minutes: payload.minutes ?? existing.minutes,
                    notes: payload.notes !== undefined ? payload.notes : existing.notes,
                  }),
          },
        });
        if (task.type === 'DSA') {
          if (existing.questionNumber != null) {
            await recomputeQuestionPoints(
              tx,
              membership.userId,
              task.id,
              existing.questionNumber,
            );
          }
          if (
            updated.questionNumber != null &&
            updated.questionNumber !== existing.questionNumber
          ) {
            await recomputeQuestionPoints(
              tx,
              membership.userId,
              task.id,
              updated.questionNumber,
            );
          }
        }
      }
    } else if (commit.action === 'DELETE' && commit.targetEntryId) {
      const existing = await tx.entry.findUnique({
        where: { id: commit.targetEntryId },
      });
      if (existing) {
        affectedDates.push(existing.appDate);
        await tx.entry.delete({ where: { id: existing.id } });
        if (task.type === 'DSA' && existing.questionNumber != null) {
          await recomputeQuestionPoints(
            tx,
            membership.userId,
            task.id,
            existing.questionNumber,
          );
        }
      }
    }
  });

  await syncAfterPastEdit(membership.id, task.id, affectedDates, currentNow);
}

export async function voteOnCommit(
  commitId: string,
  voterId: string,
  decision: 'APPROVE' | 'DENY',
  currentNow: Date,
): Promise<{ status: 'PENDING' | 'APPROVED' | 'REJECTED' }> {
  const commit = await prisma.entryCommit.findUnique({
    where: { id: commitId },
    include: {
      membership: { select: { taskId: true } },
    },
  });

  if (!commit) {
    throw Object.assign(new Error('Commit request not found'), { status: 404 });
  }
  if (commit.status !== 'PENDING') {
    throw Object.assign(new Error('This commit request is already resolved'), { status: 400 });
  }
  if (commit.requesterId === voterId) {
    throw Object.assign(new Error('You cannot vote on your own commit request'), { status: 403 });
  }

  const voterMembership = await prisma.membership.findFirst({
    where: {
      userId: voterId,
      taskId: commit.membership.taskId,
      leaveDate: null,
    },
  });
  if (!voterMembership) {
    throw Object.assign(new Error('Only active members of this task can vote'), { status: 403 });
  }

  await prisma.commitVote.upsert({
    where: { commitId_voterId: { commitId, voterId } },
    update: { decision },
    create: { commitId, voterId, decision },
  });

  if (decision === 'DENY') {
    await prisma.entryCommit.update({
      where: { id: commitId },
      data: { status: 'REJECTED', resolvedAt: currentNow },
    });
    return { status: 'REJECTED' };
  }

  const otherActiveMembers = await prisma.membership.findMany({
    where: {
      taskId: commit.membership.taskId,
      leaveDate: null,
      userId: { not: commit.requesterId },
    },
    select: { userId: true },
  });

  const votes = await prisma.commitVote.findMany({
    where: { commitId, decision: 'APPROVE' },
    select: { voterId: true },
  });
  const approvedVoterIds = new Set(votes.map((v) => v.voterId));
  const allApproved = otherActiveMembers.every((m) => approvedVoterIds.has(m.userId));

  if (allApproved) {
    await prisma.entryCommit.update({
      where: { id: commitId },
      data: { status: 'APPROVED', resolvedAt: currentNow },
    });
    await applyApprovedCommit(commitId, currentNow);
    return { status: 'APPROVED' };
  }

  return { status: 'PENDING' };
}

export async function adminResolveCommit(
  commitId: string,
  adminId: string,
  decision: 'APPROVE' | 'DENY',
  currentNow: Date,
): Promise<{ status: 'APPROVED' | 'REJECTED' }> {
  const commit = await prisma.entryCommit.findUnique({ where: { id: commitId } });
  if (!commit) {
    throw Object.assign(new Error('Commit request not found'), { status: 404 });
  }
  if (commit.status !== 'PENDING') {
    throw Object.assign(new Error('This commit request is already resolved'), { status: 400 });
  }

  const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

  await prisma.$transaction(async (tx) => {
    await tx.entryCommit.update({
      where: { id: commitId },
      data: { status: nextStatus, resolvedAt: currentNow },
    });
    await tx.auditLog.create({
      data: {
        adminId,
        action: decision === 'APPROVE' ? 'COMMIT_FORCE_APPROVE' : 'COMMIT_FORCE_DENY',
        targetType: 'ENTRY_COMMIT',
        targetId: commitId,
        details: {
          requesterId: commit.requesterId,
          action: commit.action,
          appDate: commit.appDate,
          message: commit.message,
        } as Prisma.InputJsonValue,
      },
    });
  });

  if (nextStatus === 'APPROVED') {
    await applyApprovedCommit(commitId, currentNow);
  }

  return { status: nextStatus };
}
