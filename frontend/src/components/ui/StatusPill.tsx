import { AlertTriangle, CheckCircle2, Clock, PauseCircle, ShieldAlert } from 'lucide-react';

export type DayStatus =
  | 'completed'
  | 'in_progress'
  | 'leave'
  | 'compensated'
  | 'missed'
  | 'compensating';

interface StatusPillProps {
  status: DayStatus;
  label?: string;
}

const statusConfig: Record<
  DayStatus,
  { defaultLabel: string; bg: string; text: string; border: string; Icon: typeof CheckCircle2 }
> = {
  completed: {
    defaultLabel: 'Completed',
    bg: 'bg-[var(--accent-jade-soft)]',
    text: 'text-[var(--accent-jade-text)]',
    border: 'border-[var(--accent-jade)]/30',
    Icon: CheckCircle2,
  },
  in_progress: {
    defaultLabel: 'In progress',
    bg: 'bg-[var(--bg-elevated)]',
    text: 'text-[var(--text-secondary)]',
    border: 'border-[var(--border-subtle)]',
    Icon: Clock,
  },
  leave: {
    defaultLabel: 'Leave',
    bg: 'bg-[var(--accent-leave-soft)]',
    text: 'text-[var(--accent-leave)]',
    border: 'border-[var(--accent-leave)]/30',
    Icon: PauseCircle,
  },
  compensated: {
    defaultLabel: 'Compensated',
    bg: 'bg-[var(--accent-jade-soft)]',
    text: 'text-[var(--accent-jade-text)]',
    border: 'border-[var(--accent-jade)]/30',
    Icon: CheckCircle2,
  },
  compensating: {
    defaultLabel: 'Compensation Active',
    bg: 'bg-[var(--accent-ochre-soft)]',
    text: 'text-[var(--accent-ochre-text)]',
    border: 'border-[var(--accent-ochre-border)]',
    Icon: AlertTriangle,
  },
  missed: {
    defaultLabel: 'Missed',
    bg: 'bg-[var(--accent-danger-soft)]',
    text: 'text-[var(--accent-danger)]',
    border: 'border-[var(--accent-danger)]/30',
    Icon: ShieldAlert,
  },
};

export function StatusPill({ status, label }: StatusPillProps) {
  const { defaultLabel, bg, text, border, Icon } = statusConfig[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${bg} ${text} ${border}`}
    >
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{label ?? defaultLabel}</span>
    </span>
  );
}
