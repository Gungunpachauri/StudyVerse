import { describe, expect, it } from 'vitest';
import { computeReward, levelFromXp, levelProgress } from './rewards';
import { activeMinutes, dayKey } from './time';

describe('computeReward', () => {
  it('gives nothing under 5 minutes', () => {
    expect(computeReward({ activeMin: 4.9, completed: true, minutesToday: 0 })).toEqual({ minutes: 4, xp: 0, coins: 0, tapered: false, together: false });
  });

  it('rewards a completed 25 minute session', () => {
    expect(computeReward({ activeMin: 25, completed: true, minutesToday: 0 })).toEqual({ minutes: 25, xp: 15, coins: 7, tapered: false, together: false });
  });

  it('adds the together bonus when someone focused with you', () => {
    expect(computeReward({ activeMin: 25, completed: true, minutesToday: 0, together: true })).toEqual({ minutes: 25, xp: 18, coins: 8, tapered: false, together: true });
    expect(computeReward({ activeMin: 3, completed: true, minutesToday: 0, together: true }).together).toBe(false);
  });

  it('rewards a completed 50 minute session', () => {
    expect(computeReward({ activeMin: 50, completed: true, minutesToday: 0 })).toMatchObject({ xp: 28, coins: 12 });
  });

  it('keeps rewards for minutes done when ending early, without completion bonuses', () => {
    expect(computeReward({ activeMin: 20, completed: false, minutesToday: 0 })).toEqual({ minutes: 20, xp: 10, coins: 4, tapered: false, together: false });
  });

  it('halves rewards past the daily taper', () => {
    const r = computeReward({ activeMin: 60, completed: false, minutesToday: 240 });
    expect(r).toEqual({ minutes: 60, xp: 15, coins: 6, tapered: true, together: false });
  });

  it('tapers only the part past the limit', () => {
    const r = computeReward({ activeMin: 60, completed: false, minutesToday: 220 });
    // 20 full minutes + 40 half minutes = 40 effective minutes
    expect(r).toMatchObject({ xp: 20, coins: 8, tapered: true, together: false });
  });
});

describe('levels', () => {
  it('starts at level 1 and grows', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(24)).toBe(1);
    expect(levelFromXp(25)).toBe(2);
    expect(levelFromXp(100)).toBe(3);
    expect(levelProgress(50)).toBeCloseTo(1 / 3);
  });
});

describe('time helpers', () => {
  it('excludes paused time', () => {
    const t = { startedAt: 0, pausedAt: null, pausedMs: 5 * 60000 };
    expect(activeMinutes(t, 30 * 60000)).toBe(25);
  });

  it('excludes the current pause', () => {
    const t = { startedAt: 0, pausedAt: 20 * 60000, pausedMs: 0 };
    expect(activeMinutes(t, 30 * 60000)).toBe(20);
  });

  it('formats local days', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30).getTime())).toBe('2026-01-05');
  });
});
