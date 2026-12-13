import { create } from 'zustand';
import { TIME_SCALE } from '../config';

// An optional break after a session: playtime, never a countdown to guilt. Timestamp-based, kept across a reload,
// and shared in my pose so others see "on a break".

const KEY = 'studyverse-break';
const read = (): number | null => {
  const v = Number(localStorage.getItem(KEY));
  return v > Date.now() ? v : null;
};
export const breakTime = create<{ endsAt: number | null }>(() => ({ endsAt: read() }));

export function startBreak(min: number) {
  const endsAt = Date.now() + (min * 60000) / TIME_SCALE;
  localStorage.setItem(KEY, String(endsAt));
  breakTime.setState({ endsAt });
}
export function endBreak() {
  localStorage.removeItem(KEY);
  breakTime.setState({ endsAt: null });
}
export function extendBreak(min: number) {
  const endsAt = (breakTime.getState().endsAt ?? Date.now()) + (min * 60000) / TIME_SCALE;
  localStorage.setItem(KEY, String(endsAt));
  breakTime.setState({ endsAt });
}
