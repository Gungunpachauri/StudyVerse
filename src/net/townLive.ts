import { createStore } from 'zustand/vanilla';
import { limitToLast, onDisconnect, onValue, push, query, ref, remove, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { myHousehold, town, townsEnabled, type TownState } from './town';
import { peers, type Peer } from './peers';
import { SAY_MAX, syncHomeAt, together, type Pose, type Said } from './together';
import { gameStore } from '../store/store';
import { DEFAULT_LOOK, isLook, type Look } from '../logic/people';
import { cleanHome, type HomeItem } from '../logic/home';
import { dayKey, weekKey } from '../logic/time';

// Live town (steps 4-7 of "Towns" in docs/design.md): who is online and where, the people in my place, knocking and
// visits, my household's house and mailbox, the noticeboard, the library table timers and the town goal.
// Data layout and rules: docs/town-data.md. Transient: nothing here is saved locally except mute and block.

export interface Person {
  uid: string;
  name: string;
  look: Look | null;
  online: boolean;
  /** The place they are in while online. */
  place: string | null;
  /** Focus minutes on their latest study day, and in their latest week (by their own clock). */
  today: { day: string; minutes: number } | null;
  week: { id: string; minutes: number } | null;
}
export interface Knock {
  uid: string;
  name: string;
  at: number;
}
export interface Mail {
  id: string;
  from: string;
  name: string;
  text: string;
  at: number;
}
export interface Notice {
  id: string;
  uid: string;
  name: string;
  text: string;
  at: number;
}
/** A study timer shared by everyone at one library table. */
export interface TableTimer {
  by: string;
  name: string;
  startedAt: number;
  endsAt: number;
}

export interface LiveState {
  /** The place I'm in: street, library, cafe or house-<householdId>. */
  place: string | null;
  people: Record<string, Person>;
  /** People knocking at my house. */
  knocks: Knock[];
  /** Houses that let me in, and until when (ms). */
  visits: Record<string, number>;
  /** Houses I'm knocking at. */
  knocking: Record<string, true>;
  mail: Mail[];
  notices: Notice[];
  tables: Record<string, TableTimer>;
  /** The furniture of the house I'm visiting. */
  visitHome: { hh: string; items: HomeItem[] } | null;
  muted: string[];
  blocked: string[];
  /** My desk in the town library (index into the library's desks). */
  desk: number | null;
  /** A message for the player (shown as a toast by the UI). */
  note: { text: string; at: number } | null;
}

const PREFS_KEY = 'studyverse-town-prefs';
const loadPrefs = (): { muted: string[]; blocked: string[] } => {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as { muted?: unknown; blocked?: unknown };
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((u): u is string => typeof u === 'string') : []);
    return { muted: list(v.muted), blocked: list(v.blocked) };
  } catch {
    return { muted: [], blocked: [] };
  }
};

export const live = createStore<LiveState>(() => ({
  place: null,
  people: {},
  knocks: [],
  visits: {},
  knocking: {},
  mail: [],
  notices: [],
  tables: {},
  visitHome: null,
  ...loadPrefs(),
  desk: null,
  note: null,
}));
if (import.meta.env.DEV) (window as unknown as { __live: typeof live }).__live = live;

const say = (text: string) => live.setState({ note: { text, at: Date.now() } });
/** How long a visit lasts once someone lets you in. */
const VISIT_MS = 2 * 60 * 60 * 1000;
/** Knocks older than this are not shown. */
const KNOCK_FRESH_MS = 10 * 60 * 1000;
const SAY_FRESH_MS = 60_000;
export const NOTE_MAX = 200;

// ---------------- who is who ----------------

const hashOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Someone's look: their choice, or one of the two defaults (always the same one for the same person). */
const lookOf = (uid: string): Look => live.getState().people[uid]?.look ?? (hashOf(uid) % 2 ? DEFAULT_LOOK.one : DEFAULT_LOOK.two);
export const nameOf = (uid: string): string => live.getState().people[uid]?.name ?? 'A neighbour';
export const firstName = (name: string) => name.split(' ')[0];

/** Whether anyone in this household is online now. */
function someoneHome(hh: string): boolean {
  const house = town.getState().households[hh];
  const people = live.getState().people;
  return !!house?.members.some((uid) => people[uid]?.online);
}
export function studiedToday(uid: string): boolean {
  const t = live.getState().people[uid]?.today;
  return !!t && t.day === dayKey(Date.now()) && t.minutes > 0;
}
export function householdStudiedToday(hh: string): boolean {
  return !!town.getState().households[hh]?.members.some(studiedToday);
}

/** The town goal: everyone's focus minutes this week, toward 3 hours per person (at least 5 hours). */
export function townGoal(s: LiveState = live.getState(), t: TownState = town.getState()): { done: number; target: number; week: string } {
  const week = weekKey(Date.now());
  const done = Object.values(s.people).reduce((a, p) => a + (p.week?.id === week ? p.week.minutes : 0), 0);
  return { done, target: Math.max(300, t.members.length * 180), week };
}

// ---------------- the people in my place ----------------

let here: Record<string, { pose?: Pose; say?: Said }> = {};

function recomputePeers() {
  if (!townsEnabled) return;
  const s = live.getState();
  const me = town.getState().me?.uid;
  const now = Date.now();
  const list: Peer[] = [];
  for (const [uid, h] of Object.entries(here)) {
    if (uid === me || s.blocked.includes(uid)) continue;
    const said = h.say && typeof h.say.text === 'string' && Math.abs(now - h.say.at) < SAY_FRESH_MS && !s.muted.includes(uid) ? { text: h.say.text.slice(0, SAY_MAX), at: h.say.at } : null;
    list.push({ uid, name: nameOf(uid), look: lookOf(uid), pose: h.pose ?? null, say: said });
  }
  peers.setState({ list });
}

// ---------------- starting and stopping ----------------

let ctx: { townId: string; uid: string; name: string } | null = null;
let subs: Unsubscribe[] = [];
let hhSubs: Unsubscribe[] = [];
let hhFor: string | null = null;
let hereSub: Unsubscribe | null = null;
let visitSub: Unsubscribe | null = null;
const knockSubs: Record<string, Unsubscribe[]> = {};
const T = () => `towns/${ctx!.townId}`;

function stopLive() {
  const d = db;
  if (ctx && d) {
    if (live.getState().place) remove(ref(d, `${T()}/here/${live.getState().place}/${ctx.uid}`)).catch(() => {});
    set(ref(d, `${T()}/players/${ctx.uid}/presence`), { online: false, lastSeen: serverTimestamp() }).catch(() => {});
  }
  subs.forEach((u) => u());
  hhSubs.forEach((u) => u());
  hereSub?.();
  visitSub?.();
  Object.values(knockSubs).flat().forEach((u) => u());
  for (const k of Object.keys(knockSubs)) delete knockSubs[k];
  subs = [];
  hhSubs = [];
  hhFor = null;
  hereSub = null;
  visitSub = null;
  here = {};
  ctx = null;
  live.setState({ people: {}, knocks: [], visits: {}, knocking: {}, mail: [], notices: [], tables: {}, visitHome: null });
  recomputePeers();
}

function startLive(townId: string, uid: string, name: string) {
  stopLive();
  const d = db;
  if (!d) return;
  ctx = { townId, uid, name };
  const presence = ref(d, `${T()}/players/${uid}/presence`);
  subs.push(
    onValue(ref(d, '.info/connected'), async (snap) => {
      if (snap.val() !== true || !ctx) return;
      try {
        await onDisconnect(presence).set({ online: false, lastSeen: serverTimestamp() });
        await set(presence, { online: true, lastSeen: serverTimestamp(), place: live.getState().place ?? 'street' });
        // After a reconnect, put myself back in my place.
        const place = live.getState().place;
        if (place) {
          await onDisconnect(ref(d, `${T()}/here/${place}/${uid}`)).remove();
          lastSent = '';
        }
      } catch (e) {
        console.warn('[studyverse] presence', e);
      }
    }),
  );
  update(ref(d, `${T()}/players/${uid}/profile`), { name: name.slice(0, 40) || 'Player', look: gameStore.getState().look }).catch(() => {});
  subs.push(
    gameStore.subscribe((s, prev) => {
      if (s.look !== prev.look && ctx) set(ref(d, `${T()}/players/${uid}/profile/look`), s.look).catch(() => {});
      if (s.sessions !== prev.sessions) publishStats();
    }),
  );
  publishStats();

  // Everyone's profile, presence and study minutes (small: one entry per person).
  subs.push(
    onValue(
      ref(d, `${T()}/players`),
      (snap) => {
        const raw = (snap.val() as Record<string, RawPlayer>) ?? {};
        const people: Record<string, Person> = {};
        for (const [id, p] of Object.entries(raw)) {
          people[id] = {
            uid: id,
            name: typeof p.profile?.name === 'string' ? p.profile.name : 'A neighbour',
            look: isLook(p.profile?.look) ? (p.profile!.look as Look) : null,
            online: p.presence?.online === true,
            place: typeof p.presence?.place === 'string' ? p.presence.place : null,
            today: p.today && typeof p.today.day === 'string' && typeof p.today.minutes === 'number' ? p.today : null,
            week: p.week && typeof p.week.id === 'string' && typeof p.week.minutes === 'number' ? p.week : null,
          };
        }
        live.setState({ people });
        recomputePeers();
      },
      () => {},
    ),
    onValue(
      query(ref(d, `${T()}/notices`), limitToLast(30)),
      (snap) => {
        const raw = (snap.val() as Record<string, Omit<Notice, 'id'>>) ?? {};
        live.setState({ notices: Object.entries(raw).map(([id, n]) => ({ id, ...n })).sort((a, b) => b.at - a.at) });
      },
      () => {},
    ),
    onValue(
      ref(d, `${T()}/tables`),
      (snap) => live.setState({ tables: (snap.val() as Record<string, TableTimer>) ?? {} }),
      () => {},
    ),
    together.subscribe((s, prev) => {
      if (s.mySay && s.mySay !== prev.mySay && ctx && live.getState().place) set(ref(d, `${T()}/here/${live.getState().place}/${uid}/say`), s.mySay).catch(() => {});
    }),
  );
  watchMyHousehold();
  // Back in the place I was already in (signing in while in the town).
  const place = live.getState().place;
  if (place) {
    live.setState({ place: null });
    setPlace(place);
  }
}

interface RawPlayer {
  profile?: { name?: unknown; look?: unknown };
  presence?: { online?: unknown; place?: unknown };
  today?: { day: string; minutes: number };
  week?: { id: string; minutes: number };
}

/** My focus minutes today and this week, for lit windows and the town goal. */
function publishStats() {
  if (!ctx || !db) return;
  const now = Date.now();
  const day = dayKey(now);
  const week = weekKey(now);
  const sessions = gameStore.getState().sessions;
  const today = sessions.filter((x) => dayKey(x.endedAt) === day).reduce((a, x) => a + x.minutes, 0);
  const thisWeek = sessions.filter((x) => weekKey(x.endedAt) === week).reduce((a, x) => a + x.minutes, 0);
  update(ref(db, `${T()}/players/${ctx.uid}`), { today: { day, minutes: Math.round(today) }, week: { id: week, minutes: Math.round(thisWeek) } }).catch(() => {});
}

/** My household's knocks and mailbox, and its furniture synced with my save. */
function watchMyHousehold() {
  const hh = myHousehold()?.id ?? null;
  if (hh === hhFor) return;
  hhSubs.forEach((u) => u());
  hhSubs = [];
  hhFor = hh;
  live.setState({ knocks: [], mail: [] });
  const d = db;
  if (!hh || !ctx || !d) return;
  const base = `${T()}/households/${hh}`;
  let seen = new Set<string>();
  hhSubs.push(
    onValue(
      ref(d, `${base}/knocks`),
      (snap) => {
        const raw = (snap.val() as Record<string, { name: string; at: number }>) ?? {};
        const knocks = Object.entries(raw)
          .map(([uid, k]) => ({ uid, name: k.name, at: k.at }))
          .filter((k) => Date.now() - k.at < KNOCK_FRESH_MS && !live.getState().blocked.includes(k.uid));
        live.setState({ knocks });
      },
      () => {},
    ),
    onValue(
      ref(d, `${base}/mail`),
      (snap) => {
        const raw = (snap.val() as Record<string, Omit<Mail, 'id'>>) ?? {};
        const mail = Object.entries(raw)
          .map(([id, m]) => ({ id, ...m }))
          .filter((m) => !live.getState().blocked.includes(m.from))
          .sort((a, b) => b.at - a.at);
        const fresh = mail.filter((m) => !seen.has(m.id) && m.from !== ctx?.uid);
        if (seen.size && fresh.length) say(`A note from ${firstName(fresh[0].name)} arrived in your mailbox.`);
        seen = new Set(mail.map((m) => m.id));
        if (!seen.size) seen.add('');
        live.setState({ mail });
      },
      () => {},
    ),
    syncHomeAt(`${base}/home`),
  );
}

// Follow the town store: start when I'm signed in to a town, restart when it changes, follow my household.
function followTown(s: ReturnType<typeof town.getState>, prev: ReturnType<typeof town.getState> | null) {
  const key = s.townId && s.me ? `${s.townId}/${s.me.uid}` : null;
  const was = ctx ? `${ctx.townId}/${ctx.uid}` : null;
  if (key !== was) {
    if (key && s.me) startLive(s.townId!, s.me.uid, s.me.name);
    else stopLive();
  } else if (!prev || s.members !== prev.members || s.households !== prev.households) {
    watchMyHousehold();
    recomputePeers();
  }
}
if (townsEnabled) {
  town.subscribe(followTown);
  // The town may already be known by the time this module loads.
  queueMicrotask(() => followTown(town.getState(), null));
}

// ---------------- places ----------------

/** Enter a place (or null to leave every place). The scenes call this when they start. */
export function setPlace(place: string | null) {
  const s = live.getState();
  if (s.place === place) return;
  const d = db;
  if (ctx && d && s.place) {
    const old = ref(d, `${T()}/here/${s.place}/${ctx.uid}`);
    onDisconnect(old).cancel().catch(() => {});
    remove(old).catch(() => {});
  }
  hereSub?.();
  hereSub = null;
  here = {};
  live.setState({ place });
  recomputePeers();
  if (!ctx || !d || !place) return;
  const mine = ref(d, `${T()}/here/${place}/${ctx.uid}`);
  onDisconnect(mine).remove().catch(() => {});
  update(ref(d, `${T()}/players/${ctx.uid}/presence`), { place }).catch(() => {});
  lastSent = '';
  hereSub = onValue(
    ref(d, `${T()}/here/${place}`),
    (snap) => {
      here = (snap.val() as typeof here) ?? {};
      recomputePeers();
    },
    () => {
      here = {};
      recomputePeers();
    },
  );
}

let lastSent = '';
let lastAt = 0;
let pending: Pose | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function sendPose(p: Pose) {
  const place = live.getState().place;
  if (!ctx || !db || !place) return;
  lastSent = JSON.stringify(p);
  lastAt = Date.now();
  set(ref(db, `${T()}/here/${place}/${ctx.uid}/pose`), p).catch(() => {});
}

/** Where I am in my place: sent only when it changed, at most every 120 ms. */
export function publishHere(p: Pose) {
  if (!ctx) return;
  const r = { ...p, x: Math.round(p.x), y: Math.round(p.y) };
  if (JSON.stringify(r) === lastSent) return;
  const wait = 120 - (Date.now() - lastAt);
  if (wait <= 0) {
    sendPose(r);
    return;
  }
  pending = r;
  if (!timer)
    timer = setTimeout(() => {
      timer = null;
      if (pending) sendPose(pending);
      pending = null;
    }, wait);
}

// ---------------- knocking and visits ----------------

/** Knock at a neighbour's door. Whoever is home gets asked to let me in. */
export async function knock(hh: string): Promise<'sent' | 'nobody' | 'in'> {
  const d = db;
  if (!ctx || !d) return 'nobody';
  if (canEnter(hh)) return 'in';
  if (!someoneHome(hh)) return 'nobody';
  const c = ctx;
  await set(ref(d, `${T()}/households/${hh}/knocks/${c.uid}`), { name: c.name.slice(0, 40) || 'Player', at: Date.now() });
  live.setState({ knocking: { ...live.getState().knocking, [hh]: true } });
  knockSubs[hh]?.forEach((u) => u());
  const houseName = town.getState().households[hh]?.name ?? 'The house';
  let knockWasThere = false;
  const done = () => {
    knockSubs[hh]?.forEach((u) => u());
    delete knockSubs[hh];
    const k = { ...live.getState().knocking };
    delete k[hh];
    live.setState({ knocking: k });
  };
  knockSubs[hh] = [
    onValue(
      ref(d, `${T()}/households/${hh}/visitors/${c.uid}/until`),
      (snap) => {
        const until = snap.val() as number | null;
        if (typeof until === 'number' && until > Date.now()) {
          live.setState({ visits: { ...live.getState().visits, [hh]: until } });
          say(`${houseName} let you in. Walk through the door to visit.`);
          done();
        }
      },
      () => {},
    ),
    onValue(
      ref(d, `${T()}/households/${hh}/knocks/${c.uid}`),
      (snap) => {
        if (snap.exists()) knockWasThere = true;
        else if (knockWasThere && !canEnter(hh)) {
          // The knock is cleared both by "Not now" and by "Let them in", whose visit can arrive a moment later:
          // keep listening for it briefly before saying nobody came.
          setTimeout(() => {
            if (!knockSubs[hh] || canEnter(hh)) return;
            say(`Nobody could come to the door at ${houseName} just now. Try again later.`);
            done();
          }, 2000);
        }
      },
      () => {},
    ),
  ];
  return 'sent';
}

export function canEnter(hh: string): boolean {
  if (myHousehold()?.id === hh) return true;
  return (live.getState().visits[hh] ?? 0) > Date.now();
}

/** Let someone who is knocking into my house for a visit. */
export async function letIn(uid: string) {
  const hh = myHousehold()?.id;
  if (!ctx || !db || !hh) return;
  await update(ref(db, `${T()}/households/${hh}`), { [`visitors/${uid}`]: { until: Date.now() + VISIT_MS }, [`knocks/${uid}`]: null });
}
export async function notNow(uid: string) {
  const hh = myHousehold()?.id;
  if (!ctx || !db || !hh) return;
  await remove(ref(db, `${T()}/households/${hh}/knocks/${uid}`));
}

/** While visiting: follow that house's furniture (read only). */
export function watchVisitHome(hh: string | null) {
  visitSub?.();
  visitSub = null;
  live.setState({ visitHome: null });
  if (!hh || !ctx || !db) return;
  visitSub = onValue(
    ref(db, `${T()}/households/${hh}/home`),
    (snap) => live.setState({ visitHome: { hh, items: cleanHome(snap.val()) } }),
    () => live.setState({ visitHome: { hh, items: [] } }),
  );
}

// ---------------- mute and block ----------------

function savePrefs() {
  const { muted, blocked } = live.getState();
  localStorage.setItem(PREFS_KEY, JSON.stringify({ muted, blocked }));
  recomputePeers();
}
export function setMuted(uid: string, on: boolean) {
  const muted = live.getState().muted.filter((u) => u !== uid);
  live.setState({ muted: on ? [...muted, uid] : muted });
  savePrefs();
}
export function setBlocked(uid: string, on: boolean) {
  const blocked = live.getState().blocked.filter((u) => u !== uid);
  live.setState({ blocked: on ? [...blocked, uid] : blocked });
  savePrefs();
}

// ---------------- mailboxes and the noticeboard ----------------

const cleanText = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);

export async function sendMail(hh: string, text: string): Promise<boolean> {
  const body = cleanText(text);
  if (!ctx || !db || !body) return false;
  await push(ref(db, `${T()}/households/${hh}/mail`), { from: ctx.uid, name: ctx.name.slice(0, 40) || 'Player', text: body, at: Date.now() });
  return true;
}
export async function deleteMail(id: string) {
  const hh = myHousehold()?.id;
  if (!ctx || !db || !hh) return;
  await remove(ref(db, `${T()}/households/${hh}/mail/${id}`));
}
export async function postNotice(text: string): Promise<boolean> {
  const body = cleanText(text);
  if (!ctx || !db || !body) return false;
  await push(ref(db, `${T()}/notices`), { uid: ctx.uid, name: ctx.name.slice(0, 40) || 'Player', text: body, at: Date.now() });
  return true;
}
export async function deleteNotice(id: string) {
  if (!ctx || !db) return;
  await remove(ref(db, `${T()}/notices/${id}`));
}

// ---------------- library tables ----------------

export const tableRunning = (t: TableTimer | undefined, now = Date.now()) => !!t && t.endsAt > now;

export function setDesk(desk: number | null) {
  live.setState({ desk });
}

/** Start a table's shared timer, unless one is already running there. */
export function startTable(table: string, endsAt: number) {
  if (!ctx || !db || tableRunning(live.getState().tables[table])) return;
  set(ref(db, `${T()}/tables/${table}`), { by: ctx.uid, name: ctx.name.slice(0, 40) || 'Player', startedAt: Date.now(), endsAt: Math.round(endsAt) }).catch(() => {});
}
