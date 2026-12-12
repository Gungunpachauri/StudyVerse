export interface TimerState {
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
}

/** Active (unpaused) minutes of a running or paused session. Timestamp based: never counts ticks. */
export function activeMinutes(t: TimerState, now: number, timeScale = 1): number {
  const pausedNow = t.pausedAt !== null ? now - t.pausedAt : 0;
  const ms = Math.max(0, now - t.startedAt - t.pausedMs - pausedNow);
  return (ms * timeScale) / 60000;
}

/** Local calendar day as YYYY-MM-DD (never toISOString, which is UTC). */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Start of the local week (Monday 00:00) containing ts. */
export function weekStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d.getTime();
}

/** The local week containing ts, named by its Monday ("2026-12-07"). */
export const weekKey = (ts: number): string => dayKey(weekStart(ts));

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
