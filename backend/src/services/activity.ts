import ExcelJS from 'exceljs';
import { prisma } from '../db.js';
import { getAppDate } from '../rules/clock.js';
import type { DayStatus } from '../rules/streak.js';

export type ActivityDayStatus =
  | 'completed'
  | 'leave'
  | 'compensated'
  | 'missed'
  | 'in progress';

export interface ActivityRow {
  entryId: string | null;
  taskId: string;
  appDate: string;
  questionNumber: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  pointsAwarded: number | null;
  minutes: number | null;
  dailyMinimum: number;
  dayStatus: ActivityDayStatus;
}

export interface TaskActivity {
  task: {
    id: string;
    name: string;
    type: 'DSA' | 'TIME';
    unit: 'POINTS' | 'MINUTES' | 'HOURS';
    dailyMinimum: number;
    isMember: boolean;
  };
  rows: ActivityRow[];
}

function mapDayResult(result: DayStatus): ActivityDayStatus {
  if (result === 'COMPLETED') return 'completed';
  if (result === 'LEAVE') return 'leave';
  if (result === 'COMPENSATED') return 'compensated';
  return 'missed';
}

export function formatTimeUnit(minutes: number, unit: 'POINTS' | 'MINUTES' | 'HOURS'): string {
  if (unit === 'HOURS') {
    const hrs = Number((minutes / 60).toFixed(2));
    return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  return `${minutes} min`;
}

export async function getUserActivity(
  userId: string,
  now: Date,
  filters: { taskId?: string; from?: string; to?: string } = {},
): Promise<{ todayAppDate: string; tasks: TaskActivity[]; scoredQuestionsByTask: Record<string, number[]> }> {
  const todayAppDate = getAppDate(now);

  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      ...(filters.taskId ? { taskId: filters.taskId } : {}),
    },
    include: {
      task: true,
      dayResults: true,
      entries: {
        orderBy: [{ appDate: 'desc' }, { createdAt: 'desc' }],
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  // Group memberships by task (supports re-joins while keeping full history)
  const byTask = new Map<string, typeof memberships>();
  for (const m of memberships) {
    const list = byTask.get(m.taskId) ?? [];
    list.push(m);
    byTask.set(m.taskId, list);
  }

  const tasks: TaskActivity[] = [];
  const scoredQuestionsByTask: Record<string, number[]> = {};

  for (const [taskId, taskMemberships] of byTask.entries()) {
    const task = taskMemberships[0].task;
    const isMember = taskMemberships.some((m) => m.leaveDate === null);

    const dayStatusByDate = new Map<string, ActivityDayStatus>();
    const allEntries: typeof taskMemberships[number]['entries'] = [];

    for (const m of taskMemberships) {
      for (const dr of m.dayResults) {
        dayStatusByDate.set(dr.appDate, mapDayResult(dr.result));
      }
      allEntries.push(...m.entries);
    }

    // Compute today's open day status
    if (!dayStatusByDate.has(todayAppDate) && isMember) {
      const todayTotal = allEntries
        .filter((e) => e.appDate === todayAppDate)
        .reduce((s, e) => s + (task.type === 'DSA' ? e.pointsAwarded : (e.minutes ?? 0)), 0);
      dayStatusByDate.set(
        todayAppDate,
        todayTotal >= task.dailyMinimum ? 'completed' : 'in progress',
      );
    }

    // Track scored questions for edit modal
    for (const e of allEntries) {
      if (e.pointsAwarded > 0 && e.questionNumber != null) {
        if (!scoredQuestionsByTask[taskId]) scoredQuestionsByTask[taskId] = [];
        if (!scoredQuestionsByTask[taskId].includes(e.questionNumber)) {
          scoredQuestionsByTask[taskId].push(e.questionNumber);
        }
      }
    }

    const datesWithEntries = new Set(allEntries.map((e) => e.appDate));
    const rows: ActivityRow[] = [];

    for (const e of allEntries) {
      rows.push({
        entryId: e.id,
        taskId,
        appDate: e.appDate,
        questionNumber: e.questionNumber,
        difficulty: e.difficulty,
        status: e.status,
        pointsAwarded: task.type === 'DSA' ? e.pointsAwarded : null,
        minutes: task.type === 'TIME' ? e.minutes : null,
        dailyMinimum: task.dailyMinimum,
        dayStatus: dayStatusByDate.get(e.appDate) ?? 'in progress',
      });
    }

    // Add closed days (leave / missed) that had no entries
    for (const [appDate, dayStatus] of dayStatusByDate.entries()) {
      if (!datesWithEntries.has(appDate)) {
        rows.push({
          entryId: null,
          taskId,
          appDate,
          questionNumber: null,
          difficulty: null,
          status: null,
          pointsAwarded: task.type === 'DSA' ? 0 : null,
          minutes: task.type === 'TIME' ? 0 : null,
          dailyMinimum: task.dailyMinimum,
          dayStatus,
        });
      }
    }

    const filtered = rows
      .filter((r) => {
        if (filters.from && r.appDate < filters.from) return false;
        if (filters.to && r.appDate > filters.to) return false;
        return true;
      })
      .sort((a, b) => b.appDate.localeCompare(a.appDate));

    tasks.push({
      task: {
        id: task.id,
        name: task.name,
        type: task.type,
        unit: task.unit,
        dailyMinimum: task.dailyMinimum,
        isMember,
      },
      rows: filtered,
    });
  }

  return { todayAppDate, tasks, scoredQuestionsByTask };
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const cleaned = name.replace(/[*?:\\/[\]]/g, ' ').trim().slice(0, 31) || 'Task';
  let candidate = cleaned;
  let suffix = 2;
  while (usedNames.has(candidate)) {
    const tag = ` (${suffix++})`;
    candidate = `${cleaned.slice(0, 31 - tag.length)}${tag}`;
  }
  usedNames.add(candidate);
  return candidate;
}

export async function buildActivityWorkbook(tasks: TaskActivity[]): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  const usedNames = new Set<string>();

  if (tasks.length === 0) {
    const sheet = workbook.addWorksheet('No Tasks');
    sheet.addRow(['No activity recorded yet.']);
    return workbook;
  }

  for (const item of tasks) {
    const sheet = workbook.addWorksheet(sanitizeSheetName(item.task.name, usedNames));

    if (item.task.type === 'DSA') {
      const header = sheet.addRow([
        'Date',
        'Question Number',
        'Difficulty',
        'Status',
        'Points',
        'Day Status',
      ]);
      header.font = { bold: true };

      for (const row of item.rows) {
        sheet.addRow([
          row.appDate,
          row.questionNumber ?? '-',
          row.difficulty ?? '-',
          row.status ?? '-',
          row.pointsAwarded ?? 0,
          row.dayStatus,
        ]);
      }
    } else {
      const header = sheet.addRow([
        'Date',
        'Time Spent',
        'Daily Minimum',
        'Day Status',
      ]);
      header.font = { bold: true };

      for (const row of item.rows) {
        sheet.addRow([
          row.appDate,
          formatTimeUnit(row.minutes ?? 0, item.task.unit),
          formatTimeUnit(row.dailyMinimum, item.task.unit),
          row.dayStatus,
        ]);
      }
    }
  }

  return workbook;
}
