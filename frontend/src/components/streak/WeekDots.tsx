import { Check, Minus, X } from 'lucide-react';

export type WeekDayState = 'done' | 'leave' | 'compensated' | 'missed' | 'upcoming';

export interface WeekDayDot {
  label: string;
  state: WeekDayState;
}

interface WeekDotsProps {
  days: WeekDayDot[];
}

export function WeekDots({ days }: WeekDotsProps) {
  return (
    <div className="flex items-center gap-2 sm:gap-2.5">
      {days.map((day, idx) => (
        <div key={`${day.label}-${idx}`} className="flex flex-col items-center gap-1.5">
          <span className="text-[10px] font-medium text-[var(--text-muted)] leading-none">
            {day.label}
          </span>

          {day.state === 'done' && (
            <span
              title={`${day.label}: Completed`}
              className="w-5 h-5 rounded-full bg-[var(--accent-jade)] text-white inline-flex items-center justify-center"
            >
              <Check className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
            </span>
          )}

          {day.state === 'compensated' && (
            <span
              title={`${day.label}: Compensated`}
              className="w-5 h-5 rounded-full bg-[var(--accent-ochre)] text-white inline-flex items-center justify-center"
            >
              <Check className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
            </span>
          )}

          {day.state === 'leave' && (
            <span
              title={`${day.label}: Leave`}
              className="w-6 h-5 rounded-full bg-[var(--accent-leave)] text-white inline-flex items-center justify-center"
            >
              <Minus className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
            </span>
          )}

          {day.state === 'missed' && (
            <span
              title={`${day.label}: Missed`}
              className="w-5 h-5 rounded-full bg-[var(--accent-danger)] text-white inline-flex items-center justify-center"
            >
              <X className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
            </span>
          )}

          {day.state === 'upcoming' && (
            <span
              title={`${day.label}: Upcoming`}
              className="w-5 h-5 rounded-full border border-[var(--border-strong)] bg-transparent inline-block"
            />
          )}
        </div>
      ))}
    </div>
  );
}
