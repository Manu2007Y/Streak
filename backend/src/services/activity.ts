import { prisma } from '../db.js';
import { getAppDate } from '../rules/clock.js';
import { getEntryValue, type TaskType } from '../rules/points.js';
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
  notes: string | null;
  imageData: string | null;
  pointsAwarded: number | null;
  minutes: number | null;
  count: number | null;
  dailyMinimum: number | null;
  dayStatus: ActivityDayStatus;
}

export interface TaskActivity {
  task: {
    id: string;
    name: string;
    type: TaskType;
    unit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
    dailyMinimum: number | null;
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

export function formatTimeUnit(
  value: number,
  unit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT',
): string {
  if (unit === 'COUNT') {
    return `${value}`;
  }
  const hrs = Math.floor(value / 60);
  const mins = value % 60;
  if (hrs > 0 && mins > 0) {
    return `${hrs} hr ${mins} min`;
  }
  if (hrs > 0) {
    return `${hrs} hr`;
  }
  return `${mins} min`;
}

export async function getUserActivity(
  userId: string,
  now: Date,
  filters: { taskId?: string; from?: string; to?: string } = {},
): Promise<{
  todayAppDate: string;
  tasks: TaskActivity[];
  scoredQuestionsByTask: Record<string, number[]>;
}> {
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
    const allEntries: (typeof taskMemberships)[number]['entries'] = [];

    for (const m of taskMemberships) {
      for (const dr of m.dayResults) {
        dayStatusByDate.set(dr.appDate, mapDayResult(dr.result));
      }
      allEntries.push(...m.entries);
    }

    if (!dayStatusByDate.has(todayAppDate) && isMember) {
      const todayTotal = allEntries
        .filter((e) => e.appDate === todayAppDate)
        .reduce((s, e) => s + getEntryValue(task.type, e), 0);
      dayStatusByDate.set(
        todayAppDate,
        task.dailyMinimum == null
          ? todayTotal > 0
            ? 'completed'
            : 'in progress'
          : todayTotal >= task.dailyMinimum
            ? 'completed'
            : 'in progress',
      );
    }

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
        notes: e.notes,
        imageData: e.imageData,
        pointsAwarded: task.type === 'DSA' ? e.pointsAwarded : null,
        minutes: task.type === 'TIME' ? e.minutes : null,
        count: task.type === 'NUMBER' ? e.count : null,
        dailyMinimum: task.dailyMinimum,
        dayStatus: dayStatusByDate.get(e.appDate) ?? 'in progress',
      });
    }

    for (const [appDate, dayStatus] of dayStatusByDate.entries()) {
      if (!datesWithEntries.has(appDate)) {
        rows.push({
          entryId: null,
          taskId,
          appDate,
          questionNumber: null,
          difficulty: null,
          status: null,
          notes: null,
          imageData: null,
          pointsAwarded: task.type === 'DSA' ? 0 : null,
          minutes: task.type === 'TIME' ? 0 : null,
          count: task.type === 'NUMBER' ? 0 : null,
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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function statusPillHtml(status: ActivityDayStatus): string {
  const cls =
    status === 'completed'
      ? 'pill-completed'
      : status === 'leave'
        ? 'pill-leave'
        : status === 'compensated'
          ? 'pill-compensated'
          : status === 'missed'
            ? 'pill-missed'
            : 'pill-progress';
  return `<span class="pill ${cls}">${escapeHtml(status)}</span>`;
}

export function buildActivityHtmlReport(params: {
  username: string;
  todayAppDate: string;
  tasks: TaskActivity[];
}): string {
  const { username, todayAppDate, tasks } = params;
  const totalEntries = tasks.reduce(
    (sum, t) => sum + t.rows.filter((r) => r.entryId !== null).length,
    0,
  );

  const sectionsHtml =
    tasks.length === 0
      ? `<div class="card empty">No activity recorded yet.</div>`
      : tasks
          .map((item) => {
            const { task, rows } = item;
            const tableHead =
              task.type === 'DSA'
                ? `<tr>
                    <th>Date</th>
                    <th>Question #</th>
                    <th>Difficulty</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th>Image</th>
                    <th class="num">Points</th>
                    <th>Day Status</th>
                  </tr>`
                : task.type === 'NUMBER'
                  ? `<tr>
                      <th>Date</th>
                      <th class="num">Count</th>
                      <th class="num">Daily Minimum</th>
                      <th>Day Status</th>
                    </tr>`
                  : `<tr>
                      <th>Date</th>
                      <th class="num">Time Spent</th>
                      <th class="num">Daily Minimum</th>
                      <th>Day Status</th>
                    </tr>`;

            const tableRows =
              rows.length === 0
                ? `<tr><td colspan="${task.type === 'DSA' ? 8 : 4}" class="muted">No entries in selected range.</td></tr>`
                : rows
                    .map((row) => {
                      if (task.type === 'DSA') {
                        const imgCell =
                          row.imageData && row.imageData.startsWith('data:image/')
                            ? `<a href="${escapeHtml(row.imageData)}" target="_blank" rel="noopener noreferrer"><img class="thumb" src="${escapeHtml(row.imageData)}" alt="Entry attachment" /></a>`
                            : '<span class="muted">—</span>';
                        const notesCell = row.notes
                          ? `<span class="notes">${escapeHtml(row.notes)}</span>`
                          : '<span class="muted">—</span>';

                        return `<tr>
                          <td class="mono">${escapeHtml(row.appDate)}</td>
                          <td class="mono">${row.questionNumber != null ? `#${row.questionNumber}` : '—'}</td>
                          <td>${row.difficulty ? escapeHtml(row.difficulty) : '—'}</td>
                          <td>${row.status ? escapeHtml(row.status) : '—'}</td>
                          <td>${notesCell}</td>
                          <td>${imgCell}</td>
                          <td class="mono num strong">${row.pointsAwarded ?? 0}</td>
                          <td>${statusPillHtml(row.dayStatus)}</td>
                        </tr>`;
                      }

                      if (task.type === 'NUMBER') {
                        return `<tr>
                          <td class="mono">${escapeHtml(row.appDate)}</td>
                          <td class="mono num strong">${row.count ?? 0}</td>
                          <td class="mono num muted">${row.dailyMinimum ?? '—'}</td>
                          <td>${statusPillHtml(row.dayStatus)}</td>
                        </tr>`;
                      }

                      return `<tr>
                        <td class="mono">${escapeHtml(row.appDate)}</td>
                        <td class="mono num strong">${escapeHtml(formatTimeUnit(row.minutes ?? 0, task.unit))}</td>
                        <td class="mono num muted">${row.dailyMinimum != null ? escapeHtml(formatTimeUnit(row.dailyMinimum, task.unit)) : '—'}</td>
                        <td>${statusPillHtml(row.dayStatus)}</td>
                      </tr>`;
                    })
                    .join('\n');

            return `<section class="card">
              <div class="card-head">
                <div>
                  <h2>${escapeHtml(task.name)}</h2>
                  <p class="sub">${escapeHtml(task.type)} &bull; ${task.dailyMinimum != null ? `Daily minimum: <span class="mono">${task.type === 'DSA' ? `${task.dailyMinimum} pts` : formatTimeUnit(task.dailyMinimum, task.unit)}</span>` : 'Weekly target task'}</p>
                </div>
                <span class="badge">${rows.length} rows</span>
              </div>
              <div class="table-wrap">
                <table>
                  <thead>${tableHead}</thead>
                  <tbody>${tableRows}</tbody>
                </table>
              </div>
            </section>`;
          })
          .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Streak Activity Report &mdash; ${escapeHtml(username)}</title>
  <style>
    :root {
      --bg: #0B0D10;
      --surface: #12151B;
      --elevated: #1A1E26;
      --border: #1F242E;
      --text: #FAFAFA;
      --secondary: #A1A1AA;
      --muted: #6B7280;
      --jade: #059669;
      --jade-soft: rgba(5, 150, 105, 0.14);
      --ochre: #D97706;
      --ochre-soft: rgba(217, 119, 6, 0.12);
      --leave: #4B6B94;
      --leave-soft: rgba(75, 107, 148, 0.2);
      --danger: #EF4444;
      --danger-soft: rgba(239, 68, 68, 0.12);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      padding: 32px 20px 64px;
    }
    .container { max-width: 1120px; margin: 0 auto; }
    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 28px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 14px; color: var(--jade); margin-bottom: 6px; }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    .meta { color: var(--secondary); font-size: 13px; margin-top: 4px; }
    .stats { display: flex; gap: 12px; flex-wrap: wrap; }
    .stat {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 14px;
      min-width: 120px;
    }
    .stat-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .stat-val { font-size: 18px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      margin-bottom: 22px;
      overflow: hidden;
    }
    .card.empty { padding: 40px; text-align: center; color: var(--secondary); font-size: 14px; }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 18px 20px;
      border-bottom: 1px solid var(--border);
    }
    h2 { margin: 0; font-size: 17px; letter-spacing: -0.01em; }
    .sub { margin: 4px 0 0; font-size: 12px; color: var(--secondary); }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 9999px;
      background: var(--elevated);
      border: 1px solid var(--border);
      color: var(--secondary);
    }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; text-align: left; }
    th {
      padding: 11px 16px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: rgba(255, 255, 255, 0.02); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .num { text-align: right; }
    .strong { font-weight: 600; color: var(--text); }
    .muted { color: var(--muted); }
    .notes { display: inline-block; max-width: 280px; white-space: pre-wrap; color: var(--secondary); font-size: 12px; line-height: 1.45; }
    .thumb { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border); display: block; }
    .pill {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 600;
      text-transform: capitalize;
      white-space: nowrap;
    }
    .pill-completed { background: var(--jade-soft); color: #10B981; border: 1px solid rgba(5,150,105,0.3); }
    .pill-compensated { background: var(--ochre-soft); color: #F59E0B; border: 1px solid rgba(217,119,6,0.35); }
    .pill-leave { background: var(--leave-soft); color: #93C5FD; border: 1px solid rgba(75,107,148,0.4); }
    .pill-missed { background: var(--danger-soft); color: #EF4444; border: 1px solid rgba(239,68,68,0.3); }
    .pill-progress { background: var(--elevated); color: var(--secondary); border: 1px solid var(--border); }
    @media print {
      body { background: #fff; color: #111; padding: 12px; }
      .card, .stat { border-color: #ddd; background: #fff; }
      th, td { border-color: #e5e7eb; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header">
      <div>
        <div class="brand">&#9679; Streak Activity Report</div>
        <h1>${escapeHtml(username)}</h1>
        <p class="meta">Exported on <span class="mono">${escapeHtml(todayAppDate)}</span> &bull; 5:30 AM IST day boundary</p>
      </div>
      <div class="stats">
        <div class="stat">
          <div class="stat-label">Tasks</div>
          <div class="stat-val">${tasks.length}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Logged Entries</div>
          <div class="stat-val">${totalEntries}</div>
        </div>
      </div>
    </header>
    ${sectionsHtml}
  </div>
</body>
</html>`;
}
