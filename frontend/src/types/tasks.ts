export type TaskType = 'DSA' | 'TIME' | 'NUMBER';
export type TaskUnit = 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';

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

export function formatWeeklyTarget(task: Pick<TaskSummary, 'type'>): string {
  if (task.type === 'DSA') {
    return '1 Optimal Hard / wk';
  }
  return 'No weekly target';
}
