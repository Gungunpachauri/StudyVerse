import type { Look } from '../logic/people';
import type { HomeItem } from '../logic/home';

export type ModeId = 'study' | 'revision' | 'practice' | 'reading';
export type PowerId = 'explore' | 'grow';
export type SkyMode = 'auto' | 'day' | 'dusk' | 'night';
export type FlowerKind = 'rose' | 'tulip' | 'sun' | 'bell' | 'gold';

export interface Topic {
  id: string;
  name: string;
  /** A completed topic is a personal milestone. */
  done: boolean;
  doneAt: number | null;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  topics: Topic[];
  archived: boolean;
  createdAt: number;
}

export interface ActiveSession {
  id: string;
  subjectId: string | null;
  topicId: string | null;
  mode: ModeId | null;
  power: PowerId;
  plannedMin: number;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  /** Someone else focused with me at some point (the together bonus). Older saves leave it out. */
  together?: boolean;
  /** Where it happened (a scene name) and, in the library, which seat. */
  place?: string;
  seat?: string;
  /** At a campfire: the others in the circle (first names). */
  with?: string[];
}

export interface SessionRecord {
  id: string;
  subjectId: string | null;
  topicId: string | null;
  mode: ModeId | null;
  power: PowerId;
  plannedMin: number;
  minutes: number;
  completed: boolean;
  startedAt: number;
  endedAt: number;
  xp: number;
  coins: number;
  note: string;
  /** How it went, if they said (never required). */
  mood?: Mood;
  /** Where it happened, which seat, and whether someone focused with me. Older records leave these out. */
  place?: string;
  seat?: string;
  together?: boolean;
  with?: string[];
}
export type Mood = 'calm' | 'good' | 'hard';

export interface Plot {
  kind: FlowerKind | null;
  stage: 0 | 1 | 2 | 3;
}

export interface SessionOutcome {
  sessionId: string;
  completed: boolean;
  minutes: number;
  xp: number;
  coins: number;
  tapered: boolean;
  together: boolean;
  levelUp: number | null;
  mistCleared: boolean;
  foundMossling: boolean;
  gardenGrew: boolean;
}

export interface SaveData {
  version: 2;
  createdAt: number;
  xp: number;
  coins: number;
  seeds: { common: number; rare: number };
  subjects: Subject[];
  sessions: SessionRecord[];
  active: ActiveSession | null;
  /** How many steps of mist have been cleared. */
  mistSteps: number;
  mossling: 'hidden' | 'found' | 'friend';
  plots: Plot[];
  settings: { dailyGoalMin: number; sky: SkyMode; sound: boolean };
  lastOutcome: SessionOutcome | null;
  /** A drink or cake from the café, waiting on my desk for the next session (optional; older saves leave it out). */
  treat?: string | null;
  /** My character. Null until chosen: then each seat has its own default look. */
  look: Look | null;
  /** Furniture bought for our house (shared with the partner when signed in). Added in version 2. */
  home: HomeItem[];
}
