export type TaskType = 'DSA' | 'TIME' | 'NUMBER';
export type TaskUnit = 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';

export type WeeklyTargetType = 'TOTAL' | 'HARD_COUNT';

export interface TaskSummary {
  id: string;
  name: string;
  type: TaskType;
  unit: TaskUnit;
  dailyMinimum: number | null;
  weeklyTarget: number | null;
  weeklyTargetType?: WeeklyTargetType | null;
  weeklyRequiresDaily?: boolean;
  leavesPerPeriod: number;
  periodWeeks: number;
  creator: { id: string; username: string };
  memberCount: number;
  isMember: boolean;
  joinDate: string | null;
  createdAt: string;
}

export interface TaskDetail extends Omit<TaskSummary, 'memberCount'> {
  members: { userId: string; username: string; joinDate: string }[];
}

export function formatAmount(value: number, type: TaskType, unit: TaskUnit): string {
  if (type === 'DSA') {
    return `${value} ${value === 1 ? 'pt' : 'pts'}`;
  }
  if (type === 'NUMBER' || unit === 'COUNT') {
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

export function formatWeeklyTarget(
  task: Pick<TaskSummary, 'type' | 'unit' | 'weeklyTarget' | 'weeklyTargetType'>,
): string {
  if (task.weeklyTarget == null) {
    return 'No weekly target';
  }
  if (task.type === 'DSA' && task.weeklyTargetType !== 'TOTAL') {
    return `${task.weeklyTarget} Optimal Hard / wk`;
  }
  return `${formatAmount(task.weeklyTarget, task.type, task.unit)} / wk`;
}

export function getTaskCadenceLabel(
  task: Pick<TaskSummary, 'dailyMinimum' | 'weeklyTarget'>,
): 'Daily Only' | 'Weekly Only' | 'Daily + Weekly' {
  if (task.dailyMinimum != null && task.weeklyTarget != null) return 'Daily + Weekly';
  if (task.dailyMinimum != null) return 'Daily Only';
  return 'Weekly Only';
}
