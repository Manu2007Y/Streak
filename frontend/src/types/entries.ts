import type { TaskType, TaskUnit } from '../types/tasks';

export type DsaDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type DsaStatus = 'OPTIMAL' | 'SOLVED';

export interface EntryItem {
  id: string;
  taskId: string;
  taskName?: string;
  taskType?: TaskType;
  taskUnit?: TaskUnit;
  appDate: string;
  questionNumber: number | null;
  difficulty: DsaDifficulty | null;
  status: DsaStatus | null;
  notes?: string | null;
  imageData?: string | null;
  minutes: number | null;
  count?: number | null;
  pointsAwarded: number;
  createdAt?: string;
}

export interface EntriesResponse {
  todayAppDate: string;
  entries: EntryItem[];
  scoredQuestionsByTask: Record<string, number[]>;
}
