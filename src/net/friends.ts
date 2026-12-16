import { createStore } from 'zustand/vanilla';
import { get, onValue, ref, set, update, type Unsubscribe } from 'firebase/database';
import { db, type Me } from './firebase';
import { applyPrefs, live } from './townLive';
import { bus } from '../game/events';
import type { Look } from '../logic/people';

// Friends, requests, blocks and mutes, kept with my account so they follow me to every device and every town.
//   friendReqs/<to>/<from>  { name, at }   a request waiting for <to>
//   friends/<me>/<uid>      true           both sides are written when a request is accepted
//   blocks/<me>/<uid>       true           private to me
//   accounts/<me>/settings/muted/<uid>  true
// The rules (database.rules.json) make sure nobody can add themselves as a friend or write past a block.

export interface Profile {
  uid: string;
  name: string;
  look?: Look;
  town?: string;
}
export interface Request {
  uid: string;
  name: string;
  at: number;
}

interface FriendsState {
  me: string | null;
  friends: Profile[];
  requests: Request[];
  /** Requests I sent and they haven't answered (this device remembers them; the rules hide other people's lists). */
  sent: string[];
  blocked: Profile[];
  muted: string[];
  /** Speech bubbles over other players' heads (an account setting; emotes always show). */
  bubbles: boolean;
}

export const friends = createStore<FriendsState>(() => ({ me: null, friends: [], requests: [], sent: [], blocked: [], muted: [], bubbles: true }));

const SENT_KEY = 'studyverse-sent-requests';
const loadSent = (me: string): string[] => {
  try {
    const all = JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}') as Record<string, string[]>;
    return Array.isArray(all[me]) ? all[me] : [];
  } catch {
    return [];
  }
};
function saveSent(sent: string[]) {
  const me = friends.getState().me;
  if (!me) return;
  let all: Record<string, string[]> = {};
  try {
    all = JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}') as Record<string, string[]>;
  } catch {
    /* start again */
  }
  all[me] = sent;
  localStorage.setItem(SENT_KEY, JSON.stringify(all));
  friends.setState({ sent });
}

// Profiles are read once and kept for the visit.
const profileCache = new Map<string, Profile>();
async function profile(uid: string): Promise<Profile> {
  const hit = profileCache.get(uid);
  if (hit) return hit;
  let p: Profile = { uid, name: 'Player' };
  if (db) {
    const v = (await get(ref(db, `profiles/${uid}`)).catch(() => null))?.val() as Omit<Profile, 'uid'> | null;
    if (v?.name) p = { uid, name: v.name, look: v.look, town: v.town };
  }
  profileCache.set(uid, p);
  return p;
}
const profiles = (uids: string[]) => Promise.all(uids.map(profile)).then((l) => l.sort((a, b) => a.name.localeCompare(b.name)));

let stop: Unsubscribe[] = [];
let myName = 'Player';

/** Follow my friends, requests, blocks and mutes: called when I sign in. */
export function startFriends(me: Me) {
  stopFriends();
  if (!db) return;
  const d = db;
  myName = me.name.slice(0, 40) || 'Player';
  const since = Date.now();
  friends.setState({ me: me.uid, friends: [], requests: [], sent: loadSent(me.uid), blocked: [], muted: [], bubbles: true });
  stop.push(onValue(ref(d, `accounts/${me.uid}/settings/bubbles`), (snap) => friends.setState({ bubbles: snap.val() !== false })));

  stop.push(
    onValue(ref(d, `friends/${me.uid}`), async (snap) => {
      const list = await profiles(Object.keys((snap.val() as Record<string, true> | null) ?? {}));
      friends.setState({ friends: list });
      // A sent request that became a friendship is no longer waiting.
      const sent = friends.getState().sent.filter((u) => !list.some((f) => f.uid === u));
      if (sent.length !== friends.getState().sent.length) saveSent(sent);
    }),
  );
  stop.push(
    onValue(ref(d, `friendReqs/${me.uid}`), (snap) => {
      const v = (snap.val() as Record<string, { name?: string; at?: number }> | null) ?? {};
      const blocked = live.getState().blocked;
      const requests = Object.entries(v)
        .filter(([uid]) => !blocked.includes(uid))
        .map(([uid, r]) => ({ uid, name: String(r.name ?? 'Player').slice(0, 40), at: Number(r.at ?? 0) }))
        .sort((a, b) => b.at - a.at);
      for (const r of requests) if (r.at > since && !friends.getState().requests.some((x) => x.uid === r.uid)) bus.emit('toast', `${r.name} would like to be friends.`);
      friends.setState({ requests });
    }),
  );
  // Blocks and mutes: the account's lists, merged once with any this device kept from before accounts existed.
  let merged = false;
  const push = () => {
    const s = friends.getState();
    applyPrefs(s.muted, s.blocked.map((b) => b.uid));
  };
  stop.push(
    onValue(ref(d, `blocks/${me.uid}`), async (snap) => {
      const uids = Object.keys((snap.val() as Record<string, true> | null) ?? {});
      if (!merged) {
        merged = true;
        const local = live.getState();
        const extra: Record<string, true | null> = {};
        for (const u of local.blocked) if (!uids.includes(u)) extra[`blocks/${me.uid}/${u}`] = true;
        for (const u of local.muted) extra[`accounts/${me.uid}/settings/muted/${u}`] = true;
        if (Object.keys(extra).length) await update(ref(d), extra).catch(() => {});
      }
      friends.setState({ blocked: await profiles(uids) });
      push();
    }),
  );
  stop.push(
    onValue(ref(d, `accounts/${me.uid}/settings/muted`), (snap) => {
      friends.setState({ muted: Object.keys((snap.val() as Record<string, true> | null) ?? {}) });
      push();
    }),
  );
}

export function stopFriends() {
  stop.forEach((f) => f());
  stop = [];
  friends.setState({ me: null, friends: [], requests: [], sent: [], blocked: [], muted: [], bubbles: true });
}

export async function setBubbles(on: boolean) {
  const me = friends.getState().me;
  friends.setState({ bubbles: on });
  if (db && me) await set(ref(db, `accounts/${me}/settings/bubbles`), on).catch(() => {});
}

const isFriend = (uid: string) => friends.getState().friends.some((f) => f.uid === uid);
export const friendState = (uid: string): 'friend' | 'asked-me' | 'sent' | 'none' => {
  const s = friends.getState();
  if (isFriend(uid)) return 'friend';
  if (s.requests.some((r) => r.uid === uid)) return 'asked-me';
  if (s.sent.includes(uid)) return 'sent';
  return 'none';
};

/** Ask someone to be friends (if they already asked me, this accepts instead). */
export async function addFriend(uid: string): Promise<boolean> {
  const me = friends.getState().me;
  if (!db || !me || uid === me) return false;
  if (friendState(uid) === 'asked-me') return acceptFriend(uid);
  try {
    await set(ref(db, `friendReqs/${uid}/${me}`), { name: myName, at: Date.now() });
    saveSent([...friends.getState().sent.filter((u) => u !== uid), uid]);
    return true;
  } catch (e) {
    // Refused: already friends, or they blocked me (the rules don't say which, on purpose).
    console.warn('[studyverse] friend request', e);
    return false;
  }
}

export async function acceptFriend(uid: string): Promise<boolean> {
  const me = friends.getState().me;
  if (!db || !me) return false;
  try {
    await update(ref(db), { [`friends/${me}/${uid}`]: true, [`friends/${uid}/${me}`]: true, [`friendReqs/${me}/${uid}`]: null });
    return true;
  } catch (e) {
    console.warn('[studyverse] accept friend', e);
    return false;
  }
}

export async function declineFriend(uid: string) {
  const me = friends.getState().me;
  if (db && me) await set(ref(db, `friendReqs/${me}/${uid}`), null).catch(() => {});
}

/** Take back a request I sent. */
export async function cancelRequest(uid: string) {
  const me = friends.getState().me;
  if (!db || !me) return;
  await set(ref(db, `friendReqs/${uid}/${me}`), null).catch(() => {});
  saveSent(friends.getState().sent.filter((u) => u !== uid));
}

export async function unfriend(uid: string) {
  const me = friends.getState().me;
  if (db && me) await update(ref(db), { [`friends/${me}/${uid}`]: null, [`friends/${uid}/${me}`]: null }).catch(() => {});
}

/** Block: also ends any friendship and request between us. They are not told. */
export async function block(uid: string, on: boolean) {
  const me = friends.getState().me;
  if (!db || !me) return;
  const patch: Record<string, true | null> = { [`blocks/${me}/${uid}`]: on ? true : null };
  if (on) {
    patch[`friends/${me}/${uid}`] = null;
    patch[`friends/${uid}/${me}`] = null;
    patch[`friendReqs/${me}/${uid}`] = null;
    if (friends.getState().sent.includes(uid)) patch[`friendReqs/${uid}/${me}`] = null;
  }
  await update(ref(db), patch).catch((e) => console.warn('[studyverse] block', e));
  if (on) saveSent(friends.getState().sent.filter((u) => u !== uid));
}

/** Mute: I stop seeing their chat. Only I am affected. */
export async function mute(uid: string, on: boolean) {
  const me = friends.getState().me;
  if (db && me) await set(ref(db, `accounts/${me}/settings/muted/${uid}`), on ? true : null).catch(() => {});
}
