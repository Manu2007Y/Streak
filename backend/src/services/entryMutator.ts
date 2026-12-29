import type { Prisma } from '@prisma/client';
import { calculateDsaPoints } from '../rules/points.js';
import { reconcileClosedDayAfterEdit } from './dayCloser.js';
import { recalculateCompletedPeriodsForDate } from './periodLocker.js';

export async function recomputeQuestionPoints(
  tx: Prisma.TransactionClient,
  userId: string,
  taskId: string,
  questionNumber: number,
): Promise<void> {
  const entries = await tx.entry.findMany({
    where: {
      questionNumber,
      membership: { userId, taskId },
    },
    orderBy: [{ appDate: 'asc' }, { createdAt: 'asc' }],
  });

  let alreadyScored = false;
  for (const entry of entries) {
    if (!entry.difficulty || !entry.status) continue;
    const pts = calculateDsaPoints(entry.difficulty, entry.status, alreadyScored);
    if (pts > 0) {
      alreadyScored = true;
    }
    if (entry.pointsAwarded !== pts) {
      await tx.entry.update({
        where: { id: entry.id },
        data: { pointsAwarded: pts },
      });
    }
  }
}

export async function syncAfterPastEdit(
  membershipId: string,
  taskId: string,
  dates: string[],
  currentNow: Date,
): Promise<void> {
  const uniqueDates = Array.from(new Set(dates)).sort();
  if (uniqueDates.length > 0) {
    await reconcileClosedDayAfterEdit(membershipId, uniqueDates[0], currentNow);
  }
  for (const d of uniqueDates) {
    await recalculateCompletedPeriodsForDate(currentNow, taskId, d);
  }
}
