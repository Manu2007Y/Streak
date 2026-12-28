import { type HeatmapCellStatus } from '../components/streak/ActivityHeatmap';
import { type WeekDayDot } from '../components/streak/WeekDots';

export interface MockTaskCard {
  id: string;
  name: string;
  type: 'DSA' | 'Time';
  unitLabel: string;
  dailyMinimum: number;
  todayProgress: number;
  dailyStreak: number;
  previousStreak?: number;
  footerMeta: string;
  weekDays: WeekDayDot[];
  isCompensationActive?: boolean;
  compensationTarget?: number;
  compensationDeadline?: string;
}

export const INITIAL_MOCK_TASKS: MockTaskCard[] = [
  {
    id: 'dsa-practice',
    name: 'DSA Practice',
    type: 'DSA',
    unitLabel: 'pts',
    dailyMinimum: 2,
    todayProgress: 2,
    dailyStreak: 14,
    footerMeta: 'Weekly target: 1 Hard question (Met ✓) • 2 leaves left',
    weekDays: [
      { label: 'M', state: 'done' },
      { label: 'T', state: 'done' },
      { label: 'W', state: 'leave' },
      { label: 'T', state: 'done' },
      { label: 'F', state: 'done' },
      { label: 'S', state: 'done' },
      { label: 'S', state: 'upcoming' },
    ],
  },
  {
    id: 'competitive-programming',
    name: 'Competitive Programming',
    type: 'Time',
    unitLabel: 'min',
    dailyMinimum: 60,
    todayProgress: 75,
    dailyStreak: 22,
    footerMeta: 'Weekly target met • 1 leaf used',
    weekDays: [
      { label: 'M', state: 'done' },
      { label: 'T', state: 'done' },
      { label: 'W', state: 'leave' },
      { label: 'T', state: 'done' },
      { label: 'F', state: 'done' },
      { label: 'S', state: 'done' },
      { label: 'S', state: 'upcoming' },
    ],
  },
  {
    id: 'system-design',
    name: 'System Design',
    type: 'Time',
    unitLabel: 'min',
    dailyMinimum: 45,
    todayProgress: 45,
    dailyStreak: 0,
    previousStreak: 31,
    footerMeta: 'Deadline: 05:30 AM IST (05h 32m remaining)',
    isCompensationActive: true,
    compensationTarget: 135,
    compensationDeadline: '05h 32m remaining',
    weekDays: [
      { label: 'M', state: 'done' },
      { label: 'T', state: 'done' },
      { label: 'W', state: 'done' },
      { label: 'T', state: 'done' },
      { label: 'F', state: 'missed' },
      { label: 'S', state: 'upcoming' },
      { label: 'S', state: 'upcoming' },
    ],
  },
];

export interface LeaderboardEntry {
  userId: string;
  username: string;
  initials: string;
  score: number;
  wins: number;
  isCurrentUser?: boolean;
}

export interface MockLeaderboardTask {
  id: string;
  name: string;
  unitLabel: string;
  weekly: LeaderboardEntry[];
  monthly: LeaderboardEntry[];
  pastWinners: { periodLabel: string; winners: string[]; score: number }[];
}

export const INITIAL_LEADERBOARDS: MockLeaderboardTask[] = [
  {
    id: 'dsa-practice',
    name: 'DSA Practice',
    unitLabel: 'pts',
    weekly: [
      { userId: 'u1', username: 'Arnav', initials: 'AR', score: 42, wins: 3 },
      { userId: 'u2', username: 'Rohit', initials: 'RS', score: 36, wins: 1, isCurrentUser: true },
      { userId: 'u3', username: 'Siddharth', initials: 'SI', score: 28, wins: 0 },
      { userId: 'u4', username: 'Varun', initials: 'VA', score: 18, wins: 0 },
    ],
    monthly: [
      { userId: 'u1', username: 'Arnav', initials: 'AR', score: 148, wins: 2 },
      { userId: 'u2', username: 'Rohit', initials: 'RS', score: 134, wins: 1, isCurrentUser: true },
      { userId: 'u3', username: 'Siddharth', initials: 'SI', score: 112, wins: 0 },
      { userId: 'u4', username: 'Varun', initials: 'VA', score: 78, wins: 0 },
    ],
    pastWinners: [
      { periodLabel: 'Week of Dec 15 – Dec 21', winners: ['Arnav'], score: 46 },
      { periodLabel: 'Week of Dec 8 – Dec 14', winners: ['Rohit', 'Arnav'], score: 39 },
      { periodLabel: 'November 2026', winners: ['Arnav'], score: 162 },
    ],
  },
  {
    id: 'competitive-programming',
    name: 'Competitive Programming',
    unitLabel: 'min',
    weekly: [
      { userId: 'u2', username: 'Rohit', initials: 'RS', score: 420, wins: 2, isCurrentUser: true },
      { userId: 'u1', username: 'Arnav', initials: 'AR', score: 390, wins: 1 },
      { userId: 'u3', username: 'Siddharth', initials: 'SI', score: 315, wins: 0 },
      { userId: 'u4', username: 'Varun', initials: 'VA', score: 240, wins: 0 },
    ],
    monthly: [
      { userId: 'u2', username: 'Rohit', initials: 'RS', score: 1680, wins: 2, isCurrentUser: true },
      { userId: 'u1', username: 'Arnav', initials: 'AR', score: 1520, wins: 1 },
      { userId: 'u3', username: 'Siddharth', initials: 'SI', score: 1210, wins: 0 },
      { userId: 'u4', username: 'Varun', initials: 'VA', score: 940, wins: 0 },
    ],
    pastWinners: [
      { periodLabel: 'Week of Dec 15 – Dec 21', winners: ['Rohit'], score: 450 },
      { periodLabel: 'November 2026', winners: ['Arnav'], score: 1740 },
    ],
  },
];

const pattern30: HeatmapCellStatus[] = [
  'level1', 'level2', 'level1', 'empty', 'level2', 'level3', 'level1', 'level2', 'level1', 'level2',
  'level2', 'level3', 'level1', 'missed', 'level2', 'level1', 'level2', 'empty', 'level2', 'level3',
  'level1', 'level2', 'missed', 'level1', 'level2', 'level3', 'leave', 'level2', 'missed', 'level2',
];

export const PAST_30_DAYS_HEATMAP = pattern30.map((status, idx) => ({
  date: `Nov ${idx + 29 > 30 ? `Dec ${idx - 1}` : idx + 29}`,
  status,
}));
