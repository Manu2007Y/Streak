export type HeatmapCellStatus = 'level1' | 'level2' | 'level3' | 'leave' | 'missed' | 'empty';

interface ActivityHeatmapProps {
  /** 30 days ordered oldest -> newest (10 cols x 3 rows). */
  cells: { date: string; status: HeatmapCellStatus }[];
}

const cellStyles: Record<HeatmapCellStatus, string> = {
  empty: 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]',
  level1: 'bg-[#065F46]',
  level2: 'bg-[#059669]',
  level3: 'bg-[#10B981]',
  leave: 'bg-[var(--accent-leave)]',
  missed: 'bg-[var(--accent-ochre)]',
};

const statusLabel: Record<HeatmapCellStatus, string> = {
  empty: 'No activity',
  level1: 'Met minimum',
  level2: 'Above minimum',
  level3: 'High output',
  leave: 'Leave',
  missed: 'Missed',
};

export function ActivityHeatmap({ cells }: ActivityHeatmapProps) {
  return (
    <div className="space-y-3">
      <div
        className="grid grid-cols-10 gap-1.5"
        role="img"
        aria-label="Past 30 days activity heatmap"
      >
        {cells.map((cell) => (
          <div
            key={cell.date}
            title={`${cell.date}: ${statusLabel[cell.status]}`}
            className={`aspect-square rounded-[4px] ${cellStyles[cell.status]}`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] pt-1">
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] inline-block" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#065F46] inline-block" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#059669] inline-block" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#10B981] inline-block" />
          <span>More</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-leave)] inline-block" />
            Leave
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-ochre)] inline-block" />
            Missed
          </span>
        </div>
      </div>
    </div>
  );
}
