import { createStore } from 'zustand/vanilla';
import { afterBuying, menuItem } from '../logic/cafe';
import { persist } from 'zustand/middleware';
import { useStore } from 'zustand';
import { TIME_SCALE } from '../config';
import { activeMinutes, dayKey } from '../logic/time';
import { computeReward, levelFromXp, REWARD } from '../logic/rewards';
import { isLook, type Look } from '../logic/people';
import { canBuy, CATALOGUE, cleanHome, type HomeItem, type ShopItem } from '../logic/home';
import type { ActiveSession, FlowerKind, ModeId, Mood, Plot, PowerId, SaveData, SessionOutcome, SessionRecord, SkyMode, Subject } from './types';

export const MIST_MAX_STEPS = 3;
export const SUBJECT_COLORS = ['#5aa0ff', '#f2c94c', '#ff8a5c', '#d27bff', '#6cc06b', '#ff8fb1', '#4fd1c5', '#c9a27a'];
export const MODES: { id: ModeId; label: string; defaultMin: number; hint: string }[] = [
  { id: 'study', label: 'Study', defaultMin: 25, hint: 'Learning something new' },
  { id: 'revision', label: 'Revision', defaultMin: 25, hint: 'Going over what you know' },
  { id: 'practice', label: 'Practice', defaultMin: 45, hint: 'Exercises, problems, projects' },
  { id: 'reading', label: 'Reading', defaultMin: 30, hint: 'Books, notes, articles' },
];
const COMMON_FLOWERS: FlowerKind[] = ['rose', 'tulip', 'sun', 'bell'];

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function fresh(): SaveData {
  return {
    version: 2,
    createdAt: Date.now(),
    xp: 0,
    coins: 10,
    seeds: { common: 2, rare: 0 },
    subjects: [],
    sessions: [],
    active: null,
    mistSteps: 0,
    mossling: 'hidden',
    plots: [0, 1, 2].map(() => ({ kind: null, stage: 0 }) as Plot),
    settings: { dailyGoalMin: 60, sky: 'auto', sound: true },
    lastOutcome: null,
    look: null,
    home: [],
  };
}

export interface Actions {
  addSubject(name: string): string | null;
  renameSubject(id: string, name: string): void;
  setSubjectColor(id: string, color: string): void;
  setArchived(id: string, archived: boolean): void;
  deleteSubject(id: string): void;
  addTopic(subjectId: string, name: string): void;
  deleteTopic(subjectId: string, topicId: string): void;
  /** Marks a topic as a completed milestone. Gives a rare seed the first time. Returns true if a seed was given. */
  setTopicDone(subjectId: string, topicId: string, done: boolean): boolean;

  startSession(opts: { subjectId: string | null; topicId: string | null; mode: ModeId | null; power: PowerId; plannedMin: number }): void;
  pause(): void;
  resume(): void;
  finishSession(completed: boolean): SessionOutcome | null;
  discardSession(): void;
  setNote(sessionId: string, note: string): void;
  clearOutcome(): void;
  /** Buy from the café menu: a drink or cake waits on my desk for the next session. */
  buyMenu(id: string, forMe?: boolean): 'ok' | 'no-coins';
  /** Take coins out of my purse (for the town jar). */
  spendCoins(n: number): boolean;
  /** Where the running session is happening (and which seat). */
  tagActive(t: { place?: string; seat?: string; with?: string[] }): void;
  /** Someone is focusing with me now: this session earns the together bonus. */
  markTogether(): void;
  setMood(sessionId: string, mood: Mood | undefined): void;

  /** Plants a seed in an empty plot: uses a rare seed first, then a common one, otherwise buys one. */
  plant(plot: number): 'planted' | 'rare' | 'bought' | 'no-coins' | 'occupied';
  befriendMossling(): void;
  setSky(sky: SkyMode): void;
  setSound(on: boolean): void;
  setDailyGoal(min: number): void;
  setLook(look: Look): void;
  /** Spend coins on a piece of furniture. It starts put away; place it with placeItem. */
  buyItem(item: ShopItem): HomeItem | 'no-coins' | 'full';
  placeItem(id: string, x: number, y: number): void;
  putAway(id: string): void;
  /** Replace the furniture list with the shared copy from Firebase. */
  setHome(items: HomeItem[]): void;
  resetAll(): void;
}

export type GameState = SaveData & Actions;

export function minutesOn(sessions: SessionRecord[], day: string): number {
  return sessions.filter((s) => dayKey(s.endedAt) === day).reduce((a, s) => a + s.minutes, 0);
}

export const gameStore = createStore<GameState>()(
  persist(
    (set, get) => ({
      ...fresh(),

      addSubject(name) {
        const n = name.trim().slice(0, 40);
        if (!n) return null;
        const id = uid();
        const color = SUBJECT_COLORS[get().subjects.length % SUBJECT_COLORS.length];
        set((s) => ({ subjects: [...s.subjects, { id, name: n, color, topics: [], archived: false, createdAt: Date.now() }] }));
        return id;
      },
      renameSubject(id, name) {
        const n = name.trim().slice(0, 40);
        if (n) set((s) => ({ subjects: s.subjects.map((x) => (x.id === id ? { ...x, name: n } : x)) }));
      },
      setSubjectColor(id, color) {
        set((s) => ({ subjects: s.subjects.map((x) => (x.id === id ? { ...x, color } : x)) }));
      },
      setArchived(id, archived) {
        set((s) => ({ subjects: s.subjects.map((x) => (x.id === id ? { ...x, archived } : x)) }));
      },
      deleteSubject(id) {
        // Sessions keep their minutes; they simply lose the subject label.
        set((s) => ({
          subjects: s.subjects.filter((x) => x.id !== id),
          sessions: s.sessions.map((x) => (x.subjectId === id ? { ...x, subjectId: null, topicId: null } : x)),
        }));
      },
      addTopic(subjectId, name) {
        const n = name.trim().slice(0, 60);
        if (!n) return;
        set((s) => ({
          subjects: s.subjects.map((x) => (x.id === subjectId ? { ...x, topics: [...x.topics, { id: uid(), name: n, done: false, doneAt: null }] } : x)),
        }));
      },
      deleteTopic(subjectId, topicId) {
        set((s) => ({ subjects: s.subjects.map((x) => (x.id === subjectId ? { ...x, topics: x.topics.filter((t) => t.id !== topicId) } : x)) }));
      },
      setTopicDone(subjectId, topicId, done) {
        const subj = get().subjects.find((x) => x.id === subjectId);
        const topic = subj?.topics.find((t) => t.id === topicId);
        if (!topic) return false;
        const firstTime = done && topic.doneAt === null;
        set((s) => ({
          subjects: s.subjects.map((x) =>
            x.id === subjectId
              ? { ...x, topics: x.topics.map((t) => (t.id === topicId ? { ...t, done, doneAt: t.doneAt ?? (done ? Date.now() : null) } : t)) }
              : x,
          ),
          seeds: firstTime ? { ...s.seeds, rare: s.seeds.rare + 1 } : s.seeds,
        }));
        return firstTime;
      },

      startSession({ subjectId, topicId, mode, power, plannedMin }) {
        if (get().active) return;
        const active: ActiveSession = {
          id: uid(),
          subjectId,
          topicId,
          mode,
          power: power === 'explore' && get().mistSteps >= MIST_MAX_STEPS ? 'grow' : power,
          plannedMin: Math.min(180, Math.max(1, Math.round(plannedMin))),
          startedAt: Date.now(),
          pausedAt: null,
          pausedMs: 0,
        };
        set({ active, lastOutcome: null });
      },
      pause() {
        const a = get().active;
        if (a && a.pausedAt === null) set({ active: { ...a, pausedAt: Date.now() } });
      },
      resume() {
        const a = get().active;
        if (a && a.pausedAt !== null) set({ active: { ...a, pausedMs: a.pausedMs + (Date.now() - a.pausedAt), pausedAt: null } });
      },
      finishSession(completed) {
        const s = get();
        const a = s.active;
        if (!a) return null;
        const now = Date.now();
        const active = Math.min(a.plannedMin, activeMinutes(a, now, TIME_SCALE));
        const today = dayKey(now);
        const reward = computeReward({ activeMin: completed ? a.plannedMin : active, completed, minutesToday: minutesOn(s.sessions, today), together: !!a.together });

        const record: SessionRecord = {
          id: a.id,
          subjectId: a.subjectId,
          topicId: a.topicId,
          mode: a.mode,
          power: a.power,
          plannedMin: a.plannedMin,
          minutes: reward.minutes,
          completed,
          startedAt: a.startedAt,
          endedAt: now,
          xp: reward.xp,
          coins: reward.coins,
          note: '',
          ...(a.place ? { place: a.place } : {}),
          ...(a.seat ? { seat: a.seat } : {}),
          ...(a.together ? { together: true } : {}),
          ...(a.with?.length ? { with: a.with.slice(0, 8) } : {}),
        };

        const powered = completed && reward.minutes >= REWARD.minRewardMin;
        const mistCleared = powered && a.power === 'explore' && s.mistSteps < MIST_MAX_STEPS;
        const foundMossling = mistCleared && s.mossling === 'hidden';
        const gardenGrew = powered && a.power === 'grow' && s.plots.some((p) => p.kind && p.stage < 3);
        const lv0 = levelFromXp(s.xp);
        const lv1 = levelFromXp(s.xp + reward.xp);

        const outcome: SessionOutcome = {
          sessionId: a.id,
          completed,
          minutes: reward.minutes,
          xp: reward.xp,
          coins: reward.coins,
          tapered: reward.tapered,
          together: reward.together,
          levelUp: lv1 > lv0 ? lv1 : null,
          mistCleared,
          foundMossling,
          gardenGrew,
        };

        set({
          active: null,
          xp: s.xp + reward.xp,
          coins: s.coins + reward.coins,
          sessions: reward.minutes > 0 ? [record, ...s.sessions] : s.sessions,
          mistSteps: mistCleared ? s.mistSteps + 1 : s.mistSteps,
          mossling: foundMossling ? 'found' : s.mossling,
          plots: gardenGrew ? s.plots.map((p) => (p.kind && p.stage < 3 ? { ...p, stage: (p.stage + 1) as Plot['stage'] } : p)) : s.plots,
          lastOutcome: outcome,
          // The café drink was had during this session.
          treat: null,
        });
        return outcome;
      },
      discardSession() {
        set({ active: null });
      },
      spendCoins(n) {
        const s = get();
        if (n <= 0 || s.coins < n) return false;
        set({ coins: s.coins - n });
        return true;
      },
      buyMenu(id, forMe = true) {
        const s = get();
        const item = menuItem(id);
        if (!item) return 'no-coins';
        const left = afterBuying(s.coins, item);
        if (left === null) return 'no-coins';
        set({ coins: left, ...(item.kind === 'home' || !forMe ? {} : { treat: item.id }) });
        return 'ok';
      },
      tagActive(t) {
        const a = get().active;
        if (a) set({ active: { ...a, ...t } });
      },
      markTogether() {
        const a = get().active;
        if (a && !a.together) set({ active: { ...a, together: true } });
      },
      setMood(sessionId, mood) {
        set((s) => ({ sessions: s.sessions.map((x) => (x.id === sessionId ? { ...x, mood } : x)) }));
      },
      setNote(sessionId, note) {
        set((s) => ({ sessions: s.sessions.map((x) => (x.id === sessionId ? { ...x, note: note.slice(0, 280) } : x)) }));
      },
      clearOutcome() {
        set({ lastOutcome: null });
      },

      plant(i) {
        const s = get();
        const p = s.plots[i];
        if (!p || p.kind) return 'occupied';
        const plotsWith = (kind: FlowerKind) => s.plots.map((x, j) => (j === i ? { kind, stage: 1 as const } : x));
        if (s.seeds.rare > 0) {
          set({ plots: plotsWith('gold'), seeds: { ...s.seeds, rare: s.seeds.rare - 1 } });
          return 'rare';
        }
        const kind = COMMON_FLOWERS[Math.floor(Math.random() * COMMON_FLOWERS.length)];
        if (s.seeds.common > 0) {
          set({ plots: plotsWith(kind), seeds: { ...s.seeds, common: s.seeds.common - 1 } });
          return 'planted';
        }
        if (s.coins >= REWARD.seedPrice) {
          set({ plots: plotsWith(kind), coins: s.coins - REWARD.seedPrice });
          return 'bought';
        }
        return 'no-coins';
      },
      befriendMossling() {
        if (get().mossling === 'found') set({ mossling: 'friend' });
      },
      setSky(sky) {
        set((s) => ({ settings: { ...s.settings, sky } }));
      },
      setSound(on) {
        set((s) => ({ settings: { ...s.settings, sound: on } }));
      },
      setDailyGoal(min) {
        set((s) => ({ settings: { ...s.settings, dailyGoalMin: Math.min(720, Math.max(5, Math.round(min))) } }));
      },
      setLook(look) {
        if (isLook(look)) set({ look: { base: look.base, hair: look.hair, top: look.top } });
      },
      buyItem(item) {
        const s = get();
        const ok = canBuy(s.coins, item, s.home.length);
        if (ok !== 'ok') return ok;
        const piece: HomeItem = { id: uid(), item, x: 0, y: 0, placed: false };
        set({ coins: s.coins - CATALOGUE[item].price, home: [...s.home, piece] });
        return piece;
      },
      placeItem(id, x, y) {
        set((s) => ({ home: s.home.map((h) => (h.id === id ? { ...h, x: Math.round(x), y: Math.round(y), placed: true } : h)) }));
      },
      putAway(id) {
        set((s) => ({ home: s.home.map((h) => (h.id === id ? { ...h, placed: false } : h)) }));
      },
      setHome(items) {
        set({ home: cleanHome(items) });
      },
      resetAll() {
        set(fresh());
      },
    }),
    {
      name: 'studyverse-save',
      version: 2,
      // Version 2 added the house furniture list; older saves start with an empty house.
      migrate: (persisted, from) => {
        const p = (persisted ?? {}) as SaveData;
        if (from < 2) return { ...p, version: 2, home: [] } as SaveData;
        return p;
      },
      partialize: (s): SaveData => ({
        version: s.version,
        createdAt: s.createdAt,
        xp: s.xp,
        coins: s.coins,
        seeds: s.seeds,
        subjects: s.subjects,
        sessions: s.sessions,
        active: s.active,
        mistSteps: s.mistSteps,
        mossling: s.mossling,
        plots: s.plots,
        settings: s.settings,
        lastOutcome: s.lastOutcome,
        treat: s.treat ?? null,
        look: s.look,
        home: s.home,
      }),
      // Saves from before characters existed have no look; a broken one falls back to the default.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SaveData>;
        // The end-of-session card survives a reload, but not for long: an old one (rewards long since counted) is dropped
        // rather than popping up days later.
        const ended = p.lastOutcome ? p.sessions?.find((x) => x.id === p.lastOutcome?.sessionId)?.endedAt : undefined;
        const lastOutcome = ended !== undefined && Date.now() - ended < 30 * 60_000 ? (p.lastOutcome ?? null) : null;
        return { ...current, ...p, lastOutcome, look: isLook(p.look) ? p.look : null, home: cleanHome(p.home), treat: p.treat && menuItem(p.treat) ? p.treat : null };
      },
    },
  ),
);

export function useGame<T>(selector: (s: GameState) => T): T {
  return useStore(gameStore, selector);
}

export const game = () => gameStore.getState();
export const subjectById = (subjects: Subject[], id: string | null) => (id ? subjects.find((s) => s.id === id) ?? null : null);
