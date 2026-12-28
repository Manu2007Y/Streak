import { motion, useReducedMotion } from 'framer-motion';
import { Award, Shuffle, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { INITIAL_LEADERBOARDS, type LeaderboardEntry } from '../data/mockData';

type PeriodTab = 'weekly' | 'monthly';

interface RankedEntry extends LeaderboardEntry {
  rank: number;
  isTied: boolean;
}

function rankEntries(entries: LeaderboardEntry[]): RankedEntry[] {
  const sorted = [...entries].sort(
    (a, b) => b.score - a.score || a.username.localeCompare(b.username),
  );
  return sorted.map((entry, idx) => {
    const firstIdx = sorted.findIndex((item) => item.score === entry.score);
    const rank = idx > 0 && sorted[idx - 1].score === entry.score ? firstIdx + 1 : idx + 1;
    const isTied = sorted.filter((item) => item.score === entry.score).length > 1;
    return { ...entry, rank, isTied };
  });
}

export function LeaderboardPage() {
  const shouldReduceMotion = useReducedMotion();
  const [boards, setBoards] = useState(INITIAL_LEADERBOARDS);
  const [selectedTaskId, setSelectedTaskId] = useState(INITIAL_LEADERBOARDS[0].id);
  const [period, setPeriod] = useState<PeriodTab>('weekly');

  const activeBoard = boards.find((b) => b.id === selectedTaskId) ?? boards[0];
  const rawEntries = period === 'weekly' ? activeBoard.weekly : activeBoard.monthly;
  const ranked = useMemo(() => rankEntries(rawEntries), [rawEntries]);

  const handleSimulateUpdate = () => {
    setBoards((prev) =>
      prev.map((board) => {
        if (board.id !== activeBoard.id) return board;
        const delta = board.unitLabel === 'pts' ? 8 : 60;
        const updatedList = board[period].map((entry) =>
          entry.username === 'Rohit' || entry.username === 'Siddharth'
            ? { ...entry, score: entry.score + delta }
            : entry,
        );
        return { ...board, [period]: updatedList };
      }),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Leaderboard</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Per-task weekly and monthly standings. Ties share the win.
          </p>
        </div>

        <Button variant="outline" onClick={handleSimulateUpdate}>
          <Shuffle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Simulate score update</span>
        </Button>
      </div>

      {/* Task Tabs + Period Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select task">
          {boards.map((board) => {
            const active = board.id === activeBoard.id;
            return (
              <button
                key={board.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTaskId(board.id)}
                className={`min-h-[44px] px-4 rounded-[var(--radius-control)] text-xs sm:text-sm font-medium cursor-pointer border transition-colors ${
                  active
                    ? 'bg-[var(--accent-jade)] text-white border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {board.name}
              </button>
            );
          })}
        </div>

        <div
          className="inline-flex p-1 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start sm:self-auto"
          role="tablist"
          aria-label="Leaderboard period"
        >
          {(['weekly', 'monthly'] as const).map((tab) => {
            const active = period === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(tab)}
                className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab === 'weekly' ? 'This Week' : 'This Month'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Ranked Table Card */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)]">
          <span>{period === 'weekly' ? 'Mon – Sun (IST)' : 'December 2026'}</span>
          <span className="font-mono-tabular">Unit: {activeBoard.unitLabel}</span>
        </div>

        <div className="space-y-2">
          {ranked.map((entry) => {
            const isFirst = entry.rank === 1 && entry.score > 0;
            return (
              <motion.div
                key={entry.userId}
                layout={!shouldReduceMotion}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-control)] border ${
                  isFirst
                    ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] border-l-[3px] border-l-[var(--accent-ochre)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-6 text-xs font-mono-tabular font-semibold text-[var(--text-muted)] shrink-0">
                    #{entry.rank}
                  </span>

                  <div className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-xs font-semibold shrink-0">
                    {entry.initials}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">
                        {entry.username} {entry.isCurrentUser ? '(You)' : ''}
                      </span>
                      {entry.isTied && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                          Tied
                        </span>
                      )}
                    </div>

                    <p className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] mt-0.5">
                      <Trophy
                        className={`w-3 h-3 ${
                          isFirst ? 'text-[var(--accent-ochre-text)]' : 'text-[var(--text-muted)]'
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular">
                        {entry.wins} {entry.wins === 1 ? 'win' : 'wins'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono-tabular">
                  <span className="text-base font-bold text-[var(--text-primary)]">
                    {entry.score}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] ml-1">
                    {activeBoard.unitLabel}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </Card>

      {/* Past Winners */}
      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-[var(--accent-ochre-text)]" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Locked Past Winners</h2>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {activeBoard.pastWinners.map((item) => (
            <div
              key={item.periodLabel}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs sm:text-sm"
            >
              <span className="text-[var(--text-secondary)]">{item.periodLabel}</span>
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  {item.winners.join(' & ')}
                </span>
                <span className="text-xs font-mono-tabular px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {item.score} {activeBoard.unitLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
