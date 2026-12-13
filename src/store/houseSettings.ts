import { createStore } from 'zustand/vanilla';
import { persist } from 'zustand/middleware';

/** My house settings (this device): whether knocks reach me, and whether they wait while I study. */
export interface HouseSettings {
  /** 'knock': people knock and I let them in; 'nobody': the door stays shut (knocks are not shown). */
  door: 'knock' | 'nobody';
  holdKnocks: boolean;
}

export const houseSettings = createStore<HouseSettings>()(
  persist(() => ({ door: 'knock', holdKnocks: true }) as HouseSettings, { name: 'studyverse-house-settings' }),
);
