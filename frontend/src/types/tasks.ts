export type TaskType = 'DSA' | 'TIME';
export type TaskUnit = 'POINTS' | 'MINUTES' | 'HOURS';

export interface TaskSummary {
  id: string;
  name: string;
  type: TaskType;
  unit: TaskUnit;
  dailyMinimum: number;
  weeklyTarget: number | null;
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
  if (unit === 'HOURS') {
    const hrs = Number((value / 60).toFixed(2));
    return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  return `${value} min`;
}

export function formatWeeklyTarget(task: Pick<TaskSummary, 'type' | 'unit' | 'weeklyTarget'>): string {
  if (task.type === 'DSA') {
    return '1 Optimal Hard / wk';
  }
  if (task.weeklyTarget == null) {
    return 'No weekly target';
  }
  return `${formatAmount(task.weeklyTarget, task.type, task.unit)} day / wk`;
}
