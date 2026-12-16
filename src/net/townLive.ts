import { createStore } from 'zustand/vanilla';
import { limitToLast, onDisconnect, onValue, push, query, ref, remove, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { myHousehold, town, townsEnabled, type TownState } from './town';
import { peers, type Peer } from './peers';
import { SAY_MAX, syncHomeAt, together, type Pose, type Said } from './together';
import { gameStore, subjectById } from '../store/store';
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
  /** An invitation to this group session. */
  group?: string;
}
export interface Notice {
  id: string;
  uid: string;
  name: string;
  text: string;
  at: number;
}
/** A study timer shared by everyone at one library table. */
/** A group session planned on the noticeboard, for the library's long table. */
export interface GroupSession {
  id: string;
  by: string;
  name: string;
  title: string;
  /** When it starts (ms). */
  at: number;
  /** How long, in minutes. */
  min: number;
  /** Who said "I'm in" (the planner always counts). */
  going: string[];
  /** Held at the campfire on the shore (else the long table), for up to `seats` people. */
  place?: 'campfire';
  seats?: number;
}
/** A lily on the garden pond: one per finished garden session, today only (then pressed into the journal). */
export interface Lily {
  uid: string;
  name: string;
  subject: string;
  min: number;
  at: number;
}
/** A star over Starwatch Hill: one per finished focus session, anywhere in town. */
export interface Star {
  id: string;
  uid: string;
  name: string;
  subject: string;
  min: number;
  at: number;
}
/** Stars in a day that bring a shooting star over the hill at dusk. */
export const SKY_GOAL = 20;
const HIDE_STARS = 'studyverse-hide-stars';
export const starsHidden = () => localStorage.getItem(HIDE_STARS) === '1';
export function hideStars(on: boolean) {
  if (on) localStorage.setItem(HIDE_STARS, '1');
  else localStorage.removeItem(HIDE_STARS);
}
/** A paper lantern sent out over the water at the end of a Campfire Night: one line about what you did. */
export interface Lantern {
  uid: string;
  name: string;
  text: string;
  /** Index into the lantern colours. */
  color: number;
  /** The campfire session it was sent from. */
  group: string;
  at: number;
}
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
  groups: GroupSession[];
  /** Who signed up for today's quiet hour in the library. */
  quiet: string[];
  /** This week's town jar: coins per member. */
  jar: Record<string, number>;
  /** Today's lilies on the garden pond (everyone's). */
  lilies: Lily[];
  /** Today's paper lanterns on the water. */
  lanterns: Lantern[];
  /** Today's stars (tonight's sky) and yesterday's (last night's sky). */
  stars: Star[];
  lastNight: Star[];
  /** I'm in the campfire circle during its quiet round (chat is off). */
  fireQuiet: boolean;
  /** I'm sitting on the Islet's blanket (its two seats share one timer). */
  islet: boolean;
  /** Sitting at the garden's arbour table (its shared timer). */
  arbour: boolean;
  /** The garden table or spot I sit at (its seat group), if any. */
  gardenSeat: string | null;
  /** The campfire session whose circle I'm sitting in (its group id), or null. */
  campfire: string | null;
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
  groups: [],
  quiet: [],
  jar: {},
  lilies: [],
  lanterns: [],
  stars: [],
  lastNight: [],
  fireQuiet: false,
  islet: false,
  arbour: false,
  gardenSeat: null,
  campfire: null,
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
  live.setState({ people: {}, knocks: [], visits: {}, knocking: {}, mail: [], notices: [], groups: [], quiet: [], jar: {}, lilies: [], lanterns: [], stars: [], lastNight: [], tables: {}, visitHome: null });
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
      if (s.sessions !== prev.sessions) {
        publishStats();
        // A star for each newly finished focus session (unless I keep mine out of the sky).
        const known = new Set(prev.sessions.map((x) => x.id));
        for (const r of s.sessions)
          if (!known.has(r.id) && r.minutes >= 1 && !starsHidden()) {
            const subject = subjectById(s.subjects, r.subjectId)?.name ?? '';
            set(push(ref(d, `${T()}/stars/${dayKey(r.endedAt)}/${uid}`)), {
              name: name.slice(0, 40) || 'Player',
              subject: subject.slice(0, 40),
              min: Math.max(1, Math.min(240, Math.round(r.minutes))),
              at: Math.min(Date.now(), r.endedAt),
            }).catch(() => {});
          }
      }
    }),
  );
  publishStats();
  // The scene may have entered its place before I was signed in (the game opens straight into the town): enter it
  // properly now, so I am seen there and see everyone in it.
  const already = live.getState().place;
  if (already) {
    live.setState({ place: null });
    setPlace(already);
  }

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
      query(ref(d, `${T()}/groups`), limitToLast(30)),
      (snap) => {
        const raw = (snap.val() as Record<string, Omit<GroupSession, 'id' | 'going'> & { going?: Record<string, true> }>) ?? {};
        const groups = Object.entries(raw).map(([id, g]) => ({ ...g, id, going: [...new Set([g.by, ...Object.keys(g.going ?? {})])] }));
        live.setState({ groups: groups.sort((a, b) => a.at - b.at) });
      },
      () => {},
    ),
    onValue(
      ref(d, `${T()}/jar/${weekKey(Date.now())}`),
      (snap) => live.setState({ jar: (snap.val() as Record<string, number>) ?? {} }),
      () => {},
    ),
    onValue(
      ref(d, `${T()}/quiet/${dayKey(Date.now())}`),
      (snap) => live.setState({ quiet: Object.keys((snap.val() as Record<string, true>) ?? {}) }),
      () => {},
    ),
    ...[
      ['stars', dayKey(Date.now())],
      ['lastNight', dayKey(Date.now() - 86_400_000)],
    ].map(([key, day]) =>
      onValue(
        ref(d, `${T()}/stars/${day}`),
        (snap) => {
          const raw = (snap.val() as Record<string, Record<string, Omit<Star, 'uid' | 'id'>>>) ?? {};
          const list = Object.entries(raw).flatMap(([u, mine]) => Object.entries(mine ?? {}).map(([id, x]) => ({ ...x, id, uid: u })));
          live.setState({ [key]: list.sort((a, b) => a.at - b.at) } as Partial<LiveState>);
        },
        () => {},
      ),
    ),
    onValue(
      ref(d, `${T()}/lilies/${dayKey(Date.now())}`),
      (snap) => {
        const raw = (snap.val() as Record<string, Record<string, Omit<Lily, 'uid'>>>) ?? {};
        const lilies = Object.entries(raw).flatMap(([uid, mine]) => Object.values(mine ?? {}).map((l) => ({ ...l, uid })));
        live.setState({ lilies: lilies.sort((a, b) => a.at - b.at) });
      },
      () => {},
    ),
    onValue(
      ref(d, `${T()}/lanterns/${dayKey(Date.now())}`),
      (snap) => {
        const raw = (snap.val() as Record<string, Omit<Lantern, 'uid'>>) ?? {};
        live.setState({ lanterns: Object.entries(raw).map(([uid, l]) => ({ ...l, uid })).sort((a, b) => a.at - b.at) });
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
    // Walking out of a house I was visiting ends the visit: coming back in takes another knock.
    const left = s.place.startsWith('house-') ? s.place.slice(6) : null;
    if (left && place && left !== myHousehold()?.id) {
      remove(ref(d, `${T()}/households/${left}/visitors/${ctx.uid}`)).catch(() => {});
      const visits = { ...s.visits };
      delete visits[left];
      live.setState({ visits });
    }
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

/** Where I am in my place: sent only when it changed, at most every 250 ms (others walk smoothly to it in between; at
 * 4 a second, 10 people walking stay well inside the free plan's 10 GB a month of downloads). */
export function publishHere(p: Pose) {
  if (!ctx) return;
  const r = { ...p, x: Math.round(p.x), y: Math.round(p.y) };
  if (JSON.stringify(r) === lastSent) return;
  const wait = 250 - (Date.now() - lastAt);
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
/** Mute and block lists from my account (src/net/friends.ts keeps them in step on every device). */
export function applyPrefs(muted: string[], blocked: string[]) {
  live.setState({ muted, blocked });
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

// ---------------- group sessions ----------------

export const GROUP_TITLE_MAX = 60;
/** A group session is listed from when it is planned until it ends. */
export const groupOver = (g: GroupSession, now = Date.now()) => g.at + g.min * 60000 < now;
/** It is on now: from 5 minutes before the start until its planned end. */
export const groupNow = (g: GroupSession, now = Date.now()) => g.at - 5 * 60000 <= now && !groupOver(g, now);

/** Plans a group session; a campfire one returns its id (for invitations). */
export async function planGroup(title: string, at: number, min: number, campfire?: { seats: number }): Promise<string | false> {
  const t = title.replace(/\s+/g, ' ').trim().slice(0, GROUP_TITLE_MAX);
  if (!ctx || !db || !t) return false;
  const r = await push(ref(db, `${T()}/groups`), {
    by: ctx.uid,
    name: ctx.name.slice(0, 40) || 'Player',
    title: t,
    at: Math.round(at),
    min: Math.round(min),
    ...(campfire ? { place: 'campfire', seats: Math.max(2, Math.min(8, Math.round(campfire.seats))) } : {}),
  });
  return r.key ?? '';
}

// ---------------- the campfire ----------------

/** After a campfire session the fire keeps going for a break round, then burns down to embers. */
export const CAMPFIRE_BREAK_MIN = 10;
export const CAMPFIRE_EMBERS_MIN = 20;
export const isCampfire = (g: GroupSession) => g.place === 'campfire';
export const groupEnd = (g: GroupSession) => g.at + g.min * 60000;
/** The fire's state for the campfire session nearest now. */
export type FireState = 'cold' | 'lit' | 'break' | 'embers';
export function campfireState(groups: GroupSession[], now = Date.now()): { g: GroupSession | null; state: FireState } {
  for (const g of groups.filter(isCampfire)) {
    const end = groupEnd(g);
    if (g.at - 5 * 60000 <= now && now < end) return { g, state: 'lit' };
    if (end <= now && now < end + CAMPFIRE_BREAK_MIN * 60000) return { g, state: 'break' };
    if (end <= now && now < end + (CAMPFIRE_BREAK_MIN + CAMPFIRE_EMBERS_MIN) * 60000) return { g, state: 'embers' };
  }
  return { g: null, state: 'cold' };
}
/** The next campfire still to come (or on now). */
export const nextCampfire = (groups: GroupSession[], now = Date.now()) => groups.filter((g) => isCampfire(g) && groupEnd(g) > now).sort((a, b) => a.at - b.at)[0] ?? null;
/** Another campfire already planned for (part of) this time, break round included. */
export const campfireClash = (groups: GroupSession[], at: number, min: number) =>
  groups.find((g) => isCampfire(g) && at < groupEnd(g) + CAMPFIRE_BREAK_MIN * 60000 && g.at < at + (min + CAMPFIRE_BREAK_MIN) * 60000) ?? null;
/** Invite a household to a campfire: a note in their mailbox with an "I'm in" button. */
export async function inviteToGroup(hh: string, g: GroupSession, when: string): Promise<boolean> {
  if (!ctx || !db) return false;
  const text = `${firstName(ctx.name)} invites you to a campfire: "${g.title}", ${when}, ${g.min} min. Come and study by the fire!`.slice(0, 200);
  await push(ref(db, `${T()}/households/${hh}/mail`), { from: ctx.uid, name: ctx.name.slice(0, 40) || 'Player', text, at: Date.now(), group: g.id });
  return true;
}
/** Say "I'm in" (or take it back). */
export async function joinGroup(id: string, on: boolean) {
  if (!ctx || !db) return;
  const r = ref(db, `${T()}/groups/${id}/going/${ctx.uid}`);
  await (on ? set(r, true) : remove(r));
}
export async function cancelGroup(id: string) {
  if (!ctx || !db) return;
  await remove(ref(db, `${T()}/groups/${id}`));
}

// ---------------- the town jar ----------------

/** Put coins in the town jar (they are already taken from my save). */
export async function addToJar(coins: number) {
  if (!ctx || !db || coins <= 0) return;
  const mine = live.getState().jar[ctx.uid] ?? 0;
  await set(ref(db, `${T()}/jar/${weekKey(Date.now())}/${ctx.uid}`), Math.min(1000, mine + coins));
}
export const jarTotal = (jar: Record<string, number>) => Object.values(jar).reduce((a, b) => a + b, 0);

// ---------------- the garden ----------------

/** The garden's arbour table shares one timer, kept with the library tables' timers. */
export const ARBOUR_TABLE = 't9';
/** Lilies in a day that make the pond flower white for the town. */
export const POND_GOAL = 20;

/** Signed in to a town (shared lilies and table timers work). */
export const liveReady = () => !!ctx && !!db;
/** My uid in the town ('' when not signed in). */
export const myUid = () => ctx?.uid ?? '';

/** Where I sit in the garden (a seat group such as 'arbour' or 'bench'), or null. */
export function setGardenSeat(group: string | null) {
  live.setState({ gardenSeat: group, arbour: group === 'arbour' });
}

/** Open my lily on the pond for a finished garden session (decoration only: rewards are unchanged). */
export async function openLily(subject: string, min: number) {
  if (!ctx || !db) return;
  await set(push(ref(db, `${T()}/lilies/${dayKey(Date.now())}/${ctx.uid}`)), {
    name: ctx.name.slice(0, 40) || 'Player',
    subject: subject.slice(0, 40),
    min: Math.max(1, Math.min(180, Math.round(min))),
    at: Date.now(),
  });
}

/** Send my paper lantern out over the water (one a night). */
export async function sendLantern(text: string, color: number, group: string): Promise<boolean> {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!ctx || !db || !t) return false;
  await set(ref(db, `${T()}/lanterns/${dayKey(Date.now())}/${ctx.uid}`), {
    name: ctx.name.slice(0, 40) || 'Player',
    text: t,
    color: Math.max(0, Math.min(4, Math.round(color))),
    group: group.slice(0, 40),
    at: Date.now(),
  });
  return true;
}
/** Owner: take a lantern's line down. */
export async function removeLantern(uid: string) {
  if (!ctx || !db) return;
  await remove(ref(db, `${T()}/lanterns/${dayKey(Date.now())}/${uid}`));
}

// ---------------- the library's quiet hour ----------------

/** Today's quiet hour in the library (by my clock). */
export const QUIET_HOUR = { from: 20, to: 21 };
export async function signQuiet(on: boolean) {
  if (!ctx || !db) return;
  const r = ref(db, `${T()}/quiet/${dayKey(Date.now())}/${ctx.uid}`);
  await (on ? set(r, true) : remove(r));
}

// ---------------- library tables ----------------

export const tableRunning = (t: TableTimer | undefined, now = Date.now()) => !!t && t.endsAt > now;

export function setDesk(desk: number | null) {
  live.setState({ desk });
}

/** The shared timer of the house I'm in (mine or one I'm visiting), if I'm in one: everyone inside can join it. */
export function houseTable(): string | null {
  const place = live.getState().place;
  return place?.startsWith('house-') ? `h${place.slice(6)}` : null;
}

/** Start a table's shared timer, unless one is already running there. */
export function startTable(table: string, endsAt: number) {
  if (!ctx || !db || tableRunning(live.getState().tables[table])) return;
  set(ref(db, `${T()}/tables/${table}`), { by: ctx.uid, name: ctx.name.slice(0, 40) || 'Player', startedAt: Date.now(), endsAt: Math.round(endsAt) }).catch(() => {});
}
