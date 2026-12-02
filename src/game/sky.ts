import type { SkyMode } from '../store/types';

export type SkyPhase = 'day' | 'dusk' | 'night';

/** The sky follows the real local clock unless the player picked one. */
export function skyPhase(mode: SkyMode, now = new Date()): SkyPhase {
  if (mode !== 'auto') return mode;
  const h = now.getHours();
  if (h >= 19 || h < 6) return 'night';
  if (h >= 17) return 'dusk';
  return 'day';
}

export const SKY_TINT: Record<SkyPhase, number> = { day: 0xffffff, dusk: 0xffc6a0, night: 0x5a64a8 };
