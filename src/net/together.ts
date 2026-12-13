import { createStore } from 'zustand/vanilla';
import { onDisconnect, onValue, ref, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { db, type Me, type Seat } from './firebase';
import { gameStore } from '../store/store';
import { DEFAULT_LOOK, isLook, type Look, type SeatPose } from '../logic/people';
import { cleanHome, type HomeItem } from '../logic/home';

// Live state of the two-player session. Transient: never saved locally, rebuilt from Firebase on every visit.

export type SceneName = 'island' | 'library' | 'house' | 'cafe' | 'hub' | 'garden';
export type Dir = 'down' | 'left' | 'right' | 'up';

/** Where a player is and what they are doing, a few times a second while they move. */
export interface Pose {
  scene: SceneName;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  sitting: boolean;
  /** How they sit (or lie) while sitting; null when standing. Older clients leave it out. */
  seat?: SeatPose | null;
  /** Their draw depth while on furniture, so they appear behind tables and under the duvet. */
  z?: number | null;
  /** While studying: when their session ends (their clock, ms), and the subject's name. Older clients leave it out. */
  focus?: number | null;
  subj?: string | null;
  /** While on a break: when it ends. */
  brk?: number | null;
}

/** One chat line, shown in a bubble over the speaker's head for a few seconds. `at` is the sender's clock (ms). */
export interface Said {
  text: string;
  at: number;
}

export const SAY_MAX = 80;
/** Lines older than this when they arrive (a late reconnect, a reload) are not shown. */
const SAY_FRESH_MS = 60_000;

function cleanSaid(v: unknown): Said | null {
  const s = v as Said | null;
  if (!s || typeof s.text !== 'string' || typeof s.at !== 'number') return null;
  const text = s.text.trim().slice(0, SAY_MAX);
  return text ? { text, at: s.at } : null;
}

export interface Partner {
  uid: string;
  name: string;
  online: boolean;
  pose: Pose | null;
  /** Their chosen character, or null for their seat's default. */
  look: Look | null;
  /** Their latest chat line, or null. */
  say: Said | null;
}

interface TogetherState {
  me: Me | null;
  seat: Seat | null;
  partner: Partner | null;
  /** My latest chat line (shown over my head even when playing alone). */
  mySay: Said | null;
}

export const together = createStore<TogetherState>(() => ({ me: null, seat: null, partner: null, mySay: null }));

// Development only: lets a test fake a partner from the browser console (window.__together.setState(...)).
if (import.meta.env.DEV) (window as unknown as { __together: typeof together }).__together = together;

let subs: Unsubscribe[] = [];
let partnerSubs: Unsubscribe[] = [];

function stopPartner() {
  partnerSubs.forEach((u) => u());
  partnerSubs = [];
}

/** Start syncing after the player has a seat on the island. */
export function startTogether(me: Me, seat: Seat) {
  stopTogether();
  if (!db) return;
  together.setState({ me, seat, partner: null });

  // Online flag: set again after every reconnect; Firebase clears it when the tab closes or the network drops.
  const presence = ref(db, `players/${me.uid}/presence`);
  subs.push(
    onValue(ref(db, '.info/connected'), async (snap) => {
      if (snap.val() !== true) return;
      await onDisconnect(presence).set({ online: false, lastSeen: serverTimestamp() });
      await set(presence, { online: true, lastSeen: serverTimestamp() });
    }),
  );
  update(ref(db, `players/${me.uid}/profile`), { name: me.name, photo: me.photo, look: gameStore.getState().look }).catch(() => {});
  subs.push(
    gameStore.subscribe((s, prev) => {
      if (s.look !== prev.look && db) set(ref(db, `players/${me.uid}/profile/look`), s.look).catch(() => {});
    }),
  );

  subs.push(syncHomeAt('island/home'));

  // Find the partner's seat, then follow their profile, presence and pose.
  const partnerSeat: Seat = seat === 'one' ? 'two' : 'one';
  subs.push(
    onValue(ref(db, `members/${partnerSeat}`), (snap) => {
      const uid = snap.val() as string | null;
      stopPartner();
      if (!uid || !db) {
        together.setState({ partner: null });
        return;
      }
      together.setState({ partner: { uid, name: 'Partner', online: false, pose: null, look: null, say: null } });
      const patch = (p: Partial<Partner>) => {
        const cur = together.getState().partner;
        if (cur?.uid === uid) together.setState({ partner: { ...cur, ...p } });
      };
      partnerSubs.push(
        onValue(ref(db, `players/${uid}/profile/name`), (s) => patch({ name: (s.val() as string) ?? 'Partner' })),
        onValue(ref(db, `players/${uid}/presence/online`), (s) => patch({ online: s.val() === true })),
        onValue(ref(db, `players/${uid}/pose`), (s) => patch({ pose: s.val() as Pose | null })),
        onValue(ref(db, `players/${uid}/profile/look`), (s) => patch({ look: isLook(s.val()) ? (s.val() as Look) : null })),
        onValue(ref(db, `players/${uid}/say`), (s) => {
          const said = cleanSaid(s.val());
          patch({ say: said && Math.abs(Date.now() - said.at) < SAY_FRESH_MS ? said : null });
        }),
      );
    }),
  );
}

/**
 * Our house's furniture is shared: one copy in the database (island/home, or the household's home in a town), one
 * entry per piece, so two people placing things at the same time do not overwrite each other. Pieces bought before
 * signing in are added to it. Returns a function that stops syncing.
 */
export function syncHomeAt(path: string): Unsubscribe {
  if (!db) return () => {};
  const homeRef = ref(db, path);
  const subs: Unsubscribe[] = [];
  const byId = (list: HomeItem[]) => Object.fromEntries(list.map((h) => [h.id, h]));
  let fromServer = false;
  let first = true;
  subs.push(
    onValue(homeRef, (snap) => {
      const remote = cleanHome(snap.val());
      if (first) {
        first = false;
        const missing = gameStore.getState().home.filter((h) => !remote.some((r) => r.id === h.id));
        if (missing.length) update(homeRef, byId(missing)).catch(() => {});
        if (!remote.length) return;
      }
      fromServer = true;
      gameStore.getState().setHome(remote);
      fromServer = false;
    }),
    gameStore.subscribe((s, prev) => {
      if (fromServer || s.home === prev.home) return;
      const changed = s.home.filter((h) => {
        const old = prev.home.find((p) => p.id === h.id);
        return !old || old.x !== h.x || old.y !== h.y || old.placed !== h.placed;
      });
      if (changed.length) update(homeRef, byId(changed)).catch(() => {});
    }),
  );
  return () => subs.forEach((u) => u());
}

export function stopTogether() {
  stopPartner();
  subs.forEach((u) => u());
  subs = [];
  const me = together.getState().me;
  if (me && db) set(ref(db, `players/${me.uid}/presence`), { online: false, lastSeen: serverTimestamp() }).catch(() => {});
  together.setState({ me: null, seat: null, partner: null, mySay: null });
}

// Pose publishing: only when something changed, at most every 120 ms, plus a final update when stopping.
let lastSent = '';
let lastAt = 0;
let pending: Pose | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function send(p: Pose) {
  const me = together.getState().me;
  if (!me || !db) return;
  lastSent = JSON.stringify(p);
  lastAt = Date.now();
  set(ref(db, `players/${me.uid}/pose`), p).catch(() => {});
}

export function publishPose(p: Pose) {
  if (!together.getState().me) return;
  const r = { ...p, x: Math.round(p.x), y: Math.round(p.y) };
  if (JSON.stringify(r) === lastSent) return;
  const wait = 120 - (Date.now() - lastAt);
  if (wait <= 0) {
    send(r);
    return;
  }
  pending = r;
  if (!timer)
    timer = setTimeout(() => {
      timer = null;
      if (pending) send(pending);
      pending = null;
    }, wait);
}

/** The look to draw for me: my choice, or my seat's default. */
export function myLook(): Look {
  return gameStore.getState().look ?? DEFAULT_LOOK[together.getState().seat ?? 'one'];
}

/** The look to draw for my partner: their choice, or the default of the other seat. */
export function partnerLook(): Look {
  const s = together.getState();
  return s.partner?.look ?? DEFAULT_LOOK[s.seat === 'two' ? 'one' : 'two'];
}
/** Say something: a bubble over my head here, and over my character on my partner's screen. */
export function say(raw: string) {
  const said = cleanSaid({ text: raw, at: Date.now() });
  if (!said) return;
  together.setState({ mySay: said });
  const me = together.getState().me;
  if (me && db) set(ref(db, `players/${me.uid}/say`), said).catch(() => {});
}
