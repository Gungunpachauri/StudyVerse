// All reward maths lives here. Starting values: rebalance after playtesting.
export const REWARD = {
  /** Sessions shorter than this give nothing. */
  minRewardMin: 5,
  /** Focus XP per active minute. */
  xpPerMin: 0.5,
  /** Bonus XP for completing a session of at least `bonusMinLength` minutes. */
  completionXp: 3,
  bonusMinLength: 15,
  /** Coins per active minute. */
  coinsPerMin: 0.2,
  completionCoins: 2,
  /** After this many focus minutes in one day, new rewards are halved. */
  taperAfterMin: 240,
  /** Studying at the same time as someone at your table (or your partner): XP and coins grow by this share. */
  togetherBonus: 0.25,
  seedPrice: 5,
} as const;

export interface RewardInput {
  activeMin: number;
  completed: boolean;
  /** Active minutes already studied earlier today. */
  minutesToday: number;
  /** Someone else was focusing with me during this session. */
  together?: boolean;
}

export interface RewardResult {
  minutes: number;
  xp: number;
  coins: number;
  /** True when part of this session fell past the daily taper. */
  tapered: boolean;
  /** True when the together bonus was added. */
  together: boolean;
}

export function computeReward({ activeMin, completed, minutesToday, together = false }: RewardInput): RewardResult {
  const minutes = Math.max(0, Math.floor(activeMin));
  if (minutes < REWARD.minRewardMin) return { minutes, xp: 0, coins: 0, tapered: false, together: false };

  const fullMin = Math.max(0, Math.min(minutes, REWARD.taperAfterMin - Math.max(0, minutesToday)));
  const halfMin = minutes - fullMin;
  const effective = fullMin + halfMin / 2;
  const bonus = completed && minutes >= REWARD.bonusMinLength;

  const xp = Math.floor(effective * REWARD.xpPerMin) + (bonus ? REWARD.completionXp : 0);
  const coins = Math.floor(effective * REWARD.coinsPerMin) + (completed ? REWARD.completionCoins : 0);
  const k = together ? 1 + REWARD.togetherBonus : 1;
  return { minutes, xp: Math.floor(xp * k), coins: Math.floor(coins * k), tapered: halfMin > 0, together };
}

/** Level from total Focus XP. Level 2 at 25 XP (about 50 focus minutes), level 3 at 100, level 4 at 225... */
export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1;
}

function xpForLevel(level: number): number {
  return 25 * (level - 1) ** 2;
}

/** Progress (0..1) from the current level to the next. */
export function levelProgress(xp: number): number {
  const lv = levelFromXp(xp);
  const lo = xpForLevel(lv);
  const hi = xpForLevel(lv + 1);
  return (xp - lo) / (hi - lo);
}
