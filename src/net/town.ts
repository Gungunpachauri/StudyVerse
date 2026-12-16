import { createStore } from 'zustand/vanilla';
import { get, onValue, ref, update, type Unsubscribe } from 'firebase/database';
import { auth, db, type Me } from './firebase';

// Invite-only towns (docs/town-data.md): creating and joining a town, households, plots and owner tools.
// Only used when VITE_TOWNS=1 (the test town for now); the live game still uses the two seats in firebase.ts.
// The database rules enforce everything here on the server; these functions just make the writes the rules expect.

export const townsEnabled = import.meta.env.VITE_TOWNS === '1';

/** Plots on the town map, numbered from 1. The map (step 3) draws one house per claimed plot. */
export const PLOT_COUNT = 12;

export interface TownInfo {
  name: string;
  owner: string;
  createdAt: number;
}
export interface TownMember {
  uid: string;
  name: string;
  joinedAt: number;
  household: string | null;
}
export interface Household {
  id: string;
  name: string;
  founder: string;
  plot: string | null;
  members: string[];
}

export interface TownState {
  me: Me | null;
  /** Still finding out which town I'm in. */
  loading: boolean;
  townId: string | null;
  info: TownInfo | null;
  /** The town invite code (members can read it). */
  code: string | null;
  members: TownMember[];
  households: Record<string, Household>;
  /** plot number -> household id */
  plots: Record<string, string>;
  /** My household's invite code, once I'm in one. */
  houseCode: string | null;
  /** Set when I was in a town but it no longer lets me in (removed by the owner). */
  removed: boolean;
}

const EMPTY: Omit<TownState, 'me' | 'loading'> = {
  townId: null,
  info: null,
  code: null,
  members: [],
  households: {},
  plots: {},
  houseCode: null,
  removed: false,
};

export const town = createStore<TownState>(() => ({ me: null, loading: false, ...EMPTY }));

if (import.meta.env.DEV) (window as unknown as { __town: typeof town }).__town = town;

/** My own entry in the town, if I'm in one. */
export function myMember(s: TownState = town.getState()): TownMember | null {
  return s.members.find((m) => m.uid === s.me?.uid) ?? null;
}
export function myHousehold(s: TownState = town.getState()): Household | null {
  const hh = myMember(s)?.household;
  return hh ? (s.households[hh] ?? null) : null;
}

// ---------------- invite links ----------------

export interface TownInvite {
  townId: string;
  code: string;
  /** Present when the link also invites into a household. */
  house: string | null;
  houseCode: string | null;
}

/** The invite in this page's address (?town=..&invite=..[&house=..&key=..]), if it was opened from a link. */
export function inviteFromUrl(): TownInvite | null {
  const q = new URLSearchParams(location.search);
  const townId = q.get('town');
  const code = q.get('invite');
  if (!townId || !code) return null;
  return { townId, code, house: q.get('house'), houseCode: q.get('key') };
}

export function clearInviteFromUrl() {
  const url = new URL(location.href);
  for (const k of ['town', 'invite', 'house', 'key']) url.searchParams.delete(k);
  history.replaceState(null, '', url);
}

/** A link that brings someone into the town, and into my house too if `withHouse`. */
export function inviteLinkFor(withHouse: boolean): string | null {
  const s = town.getState();
  if (!s.townId || !s.code) return null;
  const url = new URL(location.origin + location.pathname);
  url.searchParams.set('town', s.townId);
  url.searchParams.set('invite', s.code);
  const hh = myMember(s)?.household;
  if (withHouse && hh && s.houseCode) {
    url.searchParams.set('house', hh);
    url.searchParams.set('key', s.houseCode);
  }
  return url.toString();
}

// ---------------- reading the town ----------------

function newId(len: number): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => abc[b % abc.length]).join('');
}
const newCode = () => newId(12);

let subs: Unsubscribe[] = [];
let houseSubs: Record<string, Unsubscribe[]> = {};

function stopWatching() {
  subs.forEach((u) => u());
  Object.values(houseSubs).flat().forEach((u) => u());
  subs = [];
  houseSubs = {};
}

const T = (townId: string) => `towns/${townId}`;

/** Follow one household's public parts (name, plot, members). */
function watchHousehold(townId: string, hh: string) {
  if (!db || houseSubs[hh]) return;
  const patch = (p: Partial<Household>) => {
    const s = town.getState();
    const cur = s.households[hh] ?? { id: hh, name: 'A house', founder: '', plot: null, members: [] };
    town.setState({ households: { ...s.households, [hh]: { ...cur, ...p } } });
  };
  houseSubs[hh] = [
    onValue(ref(db, `${T(townId)}/households/${hh}/info`), (snap) => {
      const v = snap.val() as { name?: string; founder?: string; plot?: string } | null;
      patch({ name: v?.name ?? 'A house', founder: v?.founder ?? '', plot: v?.plot ?? null });
    }),
    onValue(ref(db, `${T(townId)}/households/${hh}/members`), (snap) => patch({ members: Object.keys((snap.val() as Record<string, unknown>) ?? {}) })),
  ];
}

/** Follow everything a town member can see. Households are found through members and plots. */
function watchTown(townId: string) {
  stopWatching();
  if (!db) return;
  const d = db;
  const uid = town.getState().me?.uid;
  town.setState({ ...EMPTY, townId });
  // My public profile says which town I live in (friends see "in another town").
  if (uid) void update(ref(d, `profiles/${uid}`), { town: townId }).catch(() => {});
  const fail = () => {
    // The rules stopped letting me read the town: I was removed (or it never let me in). When someone else
    // signs in on this device, the old player's listeners are refused too; that is not a removal.
    if (!uid || auth?.currentUser?.uid !== uid || town.getState().me?.uid !== uid) return;
    stopWatching();
    town.setState({ ...EMPTY, removed: true });
  };
  subs.push(
    onValue(ref(d, `${T(townId)}/info`), (s) => town.setState({ info: s.val() as TownInfo | null }), fail),
    onValue(ref(d, `${T(townId)}/invite/code`), (s) => town.setState({ code: (s.val() as string) ?? null }), () => {}),
    onValue(
      ref(d, `${T(townId)}/members`),
      (s) => {
        const raw = (s.val() as Record<string, { name: string; joinedAt: number; household?: string }>) ?? {};
        const members = Object.entries(raw)
          .map(([uid, m]) => ({ uid, name: m.name, joinedAt: m.joinedAt, household: m.household ?? null }))
          .sort((a, b) => a.joinedAt - b.joinedAt);
        town.setState({ members });
        members.forEach((m) => m.household && watchHousehold(townId, m.household));
        watchMyHouseCode(townId);
      },
      () => {},
    ),
    onValue(
      ref(d, `${T(townId)}/plots`),
      (s) => {
        const plots = (s.val() as Record<string, string>) ?? {};
        town.setState({ plots });
        Object.values(plots).forEach((hh) => watchHousehold(townId, hh));
      },
      () => {},
    ),
  );
}

let houseCodeSub: { hh: string; off: Unsubscribe } | null = null;
function watchMyHouseCode(townId: string) {
  const hh = myMember()?.household ?? null;
  if (houseCodeSub?.hh === hh) return;
  houseCodeSub?.off();
  houseCodeSub = null;
  town.setState({ houseCode: null });
  if (!hh || !db) return;
  const off = onValue(ref(db, `${T(townId)}/households/${hh}/invite/code`), (s) => town.setState({ houseCode: (s.val() as string) ?? null }), () => {});
  houseCodeSub = { hh, off };
  subs.push(() => {
    off();
    houseCodeSub = null;
  });
}

/** After sign-in: find my town (from my index) and start following it. */
export async function startTown(me: Me) {
  stopWatching();
  town.setState({ me, loading: true, ...EMPTY });
  if (!db) return;
  try {
    const mine = (await get(ref(db, `users/${me.uid}`))).val() as { town?: string } | null;
    if (mine?.town) watchTown(mine.town);
  } finally {
    town.setState({ loading: false });
  }
}

export function stopTown() {
  stopWatching();
  town.setState({ me: null, loading: false, ...EMPTY });
}

// ---------------- actions ----------------

function need(): { d: NonNullable<typeof db>; me: Me } {
  const me = town.getState().me;
  if (!db || !me) throw new Error('Sign in first.');
  return { d: db, me };
}
function needTown() {
  const r = need();
  const townId = town.getState().townId;
  if (!townId) throw new Error('Join a town first.');
  return { ...r, townId };
}
const clean = (name: string, fallback: string) => name.trim().slice(0, 40) || fallback;

/** Start a new town. I become its owner and get its invite link. */
/** Whether I may start a town (listed under /makers by hand in the console). */
export async function canStartTown(): Promise<boolean> {
  const { d, me } = need();
  try {
    return (await get(ref(d, `makers/${me.uid}`))).val() === true;
  } catch {
    return false;
  }
}

export async function createTown(name: string) {
  const { d, me } = need();
  const townId = newId(10);
  await update(ref(d), {
    [`${T(townId)}/info`]: { name: clean(name, 'Our town'), owner: me.uid, createdAt: Date.now() },
    [`${T(townId)}/invite`]: { code: newCode() },
    [`${T(townId)}/members/${me.uid}`]: { name: clean(me.name, 'Player'), joinedAt: Date.now() },
    [`users/${me.uid}`]: { town: townId },
  });
  watchTown(townId);
}

export type JoinTownError = 'bad-invite' | 'banned' | 'other';

/** Join a town with its invite code. */
export async function joinTown(inv: TownInvite): Promise<JoinTownError | null> {
  const { d, me } = need();
  try {
    await update(ref(d), {
      [`${T(inv.townId)}/joinCodes/${me.uid}`]: inv.code,
      [`${T(inv.townId)}/members/${me.uid}`]: { name: clean(me.name, 'Player'), joinedAt: Date.now() },
      [`users/${me.uid}`]: { town: inv.townId },
    });
  } catch (e) {
    console.warn('[studyverse] join town', e);
    return String(e).toLowerCase().includes('permission') ? 'bad-invite' : 'other';
  }
  watchTown(inv.townId);
  return null;
}

/** Start a new household (a house of my own) and point my membership at it. */
export async function foundHousehold(name: string) {
  const { d, me, townId } = needTown();
  const hh = newId(8);
  await update(ref(d), {
    [`${T(townId)}/households/${hh}/info`]: { name: clean(name, `${me.name.split(' ')[0]}'s house`), founder: me.uid, createdAt: Date.now() },
    [`${T(townId)}/households/${hh}/members/${me.uid}`]: '1',
    [`${T(townId)}/households/${hh}/rooms/1`]: me.uid,
    [`${T(townId)}/households/${hh}/invite`]: { code: newCode() },
    [`${T(townId)}/members/${me.uid}/household`]: hh,
    [`users/${me.uid}/household`]: hh,
  });
}

/** The rooms of a household (one per resident, at most four): room number -> uid. */
const HOUSE_ROOMS = ['1', '2', '3', '4'];

/** Move into a household with its code, taking the first free room (a house holds four). */
export async function joinHousehold(hh: string, code: string): Promise<boolean> {
  const { d, me, townId } = needTown();
  try {
    const taken = ((await get(ref(d, `${T(townId)}/households/${hh}/rooms`))).val() as Record<string, string> | null) ?? {};
    const room = HOUSE_ROOMS.find((n) => !taken[n]);
    if (!room) return false;
    await update(ref(d), {
      [`${T(townId)}/households/${hh}/joinCodes/${me.uid}`]: code,
      [`${T(townId)}/households/${hh}/members/${me.uid}`]: room,
      [`${T(townId)}/households/${hh}/rooms/${room}`]: me.uid,
      [`${T(townId)}/members/${me.uid}/household`]: hh,
      [`users/${me.uid}/household`]: hh,
    });
    return true;
  } catch (e) {
    console.warn('[studyverse] join household', e);
    return false;
  }
}

/** Leave my household (the house stays for the others). */
export async function leaveHousehold() {
  const { d, me, townId } = needTown();
  const hh = myMember()?.household;
  if (!hh) return;
  const room = (await get(ref(d, `${T(townId)}/households/${hh}/members/${me.uid}`))).val() as string | null;
  await update(ref(d), {
    ...(typeof room === 'string' ? { [`${T(townId)}/households/${hh}/rooms/${room}`]: null } : {}),
    [`${T(townId)}/households/${hh}/members/${me.uid}`]: null,
    [`${T(townId)}/members/${me.uid}/household`]: null,
    [`users/${me.uid}/household`]: null,
  });
}

/** Claim a free plot for my household. */
export async function claimPlot(plot: string): Promise<boolean> {
  const { d, townId } = needTown();
  const hh = myMember()?.household;
  if (!hh) return false;
  try {
    await update(ref(d), { [`${T(townId)}/plots/${plot}`]: hh, [`${T(townId)}/households/${hh}/info/plot`]: plot });
    return true;
  } catch (e) {
    console.warn('[studyverse] claim plot', e);
    return false;
  }
}

/** Owner: a new invite code. Old links stop working; people already in the town stay. */
export async function resetTownInvite() {
  const { d, townId } = needTown();
  await update(ref(d), { [`${T(townId)}/invite/code`]: newCode() });
}

/** Household: a new household code, so old house links stop working. */
export async function resetHouseInvite() {
  const { d, townId } = needTown();
  const hh = myMember()?.household;
  if (hh) await update(ref(d), { [`${T(townId)}/households/${hh}/invite/code`]: newCode() });
}

/** Owner: remove someone from the town and stop them rejoining with the code. */
export async function removeMember(uid: string) {
  const { d, townId } = needTown();
  const member = town.getState().members.find((m) => m.uid === uid);
  const patch: Record<string, unknown> = { [`${T(townId)}/members/${uid}`]: null, [`${T(townId)}/banned/${uid}`]: true };
  if (member?.household) {
    patch[`${T(townId)}/households/${member.household}/members/${uid}`] = null;
    const room = (await get(ref(d, `${T(townId)}/households/${member.household}/members/${uid}`))).val();
    if (typeof room === 'string') patch[`${T(townId)}/households/${member.household}/rooms/${room}`] = null;
  }
  await update(ref(d), patch);
}
