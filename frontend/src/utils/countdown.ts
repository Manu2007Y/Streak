import { useEffect, useState } from 'react';

function getRemainingToIstResetMs(nowMs: number): number {
  // 05:30 AM IST == 00:00:00 UTC
  const d = new Date(nowMs);
  const nextUtcMidnight = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + 1,
    0,
    0,
    0,
  );
  return Math.max(0, nextUtcMidnight - nowMs);
}

export function formatCountdown(ms: number): { hhmmss: string; short: string; compact: string } {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    hhmmss: `${pad(h)}:${pad(m)}:${pad(s)}`,
    short: `${pad(h)}:${pad(m)}`,
    compact: `${h}h ${pad(m)}m`,
  };
}

export function useResetCountdown() {
  const [ms, setMs] = useState(() => getRemainingToIstResetMs(Date.now()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setMs(getRemainingToIstResetMs(Date.now()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return formatCountdown(ms);
}
