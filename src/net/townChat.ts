import { createStore } from 'zustand/vanilla';
import { limitToLast, onValue, push, query, ref, remove, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { town } from './town';
import { live } from './townLive';
import { dayKey } from '../logic/time';

// The town chat: one chat for everyone in the town, kept by day (towns/<t>/chat/<day>/<id>).
// The rules allow one message every 2 seconds, and only with an account; moderators can take messages down.

export const TOWN_CHAT_MAX = 200;
export interface TownMsg {
  id: string;
  day: string;
  uid: string;
  name: string;
  text: string;
  at: number;
}
interface ChatState {
  msgs: TownMsg[];
  mods: string[];
}
export const townChat = createStore<ChatState>(() => ({ msgs: [], mods: [] }));

let stop: Unsubscribe[] = [];
let watching = '';

function watch() {
  const { townId, me } = town.getState();
  const key = townId && me ? `${townId}/${me.uid}/${dayKey(Date.now())}` : '';
  if (key === watching) return;
  watching = key;
  stop.forEach((f) => f());
  stop = [];
  townChat.setState({ msgs: [], mods: [] });
  if (!key || !db) return;
  const day = dayKey(Date.now());
  stop.push(
    onValue(query(ref(db, `towns/${townId}/chat/${day}`), limitToLast(80)), (snap) => {
      const v = (snap.val() as Record<string, Omit<TownMsg, 'id' | 'day'>> | null) ?? {};
      townChat.setState({
        msgs: Object.entries(v)
          .map(([id, m]) => ({ id, day, uid: String(m.uid), name: String(m.name ?? 'Player').slice(0, 40), text: String(m.text ?? '').slice(0, TOWN_CHAT_MAX), at: Number(m.at) || 0 }))
          .sort((a, b) => a.at - b.at),
      });
    }),
  );
  stop.push(onValue(ref(db, `towns/${townId}/mods`), (snap) => townChat.setState({ mods: Object.keys((snap.val() as object | null) ?? {}) })));
}
town.subscribe(watch);
// A new day starts a new page of chat.
setInterval(watch, 60_000);

/** Messages I should see: not from people I blocked or muted. */
export const visibleMsgs = (msgs: TownMsg[]) => {
  const { blocked, muted } = live.getState();
  return msgs.filter((m) => !blocked.includes(m.uid) && !muted.includes(m.uid));
};

export const canModerate = () => {
  const t = town.getState();
  return !!t.me && (t.info?.owner === t.me.uid || townChat.getState().mods.includes(t.me.uid));
};

export async function sendTownChat(text: string): Promise<boolean> {
  const { townId, me } = town.getState();
  const body = text.replace(/\s+/g, ' ').trim().slice(0, TOWN_CHAT_MAX);
  if (!db || !townId || !me || !body) return false;
  const day = dayKey(Date.now());
  const id = push(ref(db, `towns/${townId}/chat/${day}`)).key!;
  try {
    await update(ref(db), {
      [`towns/${townId}/chat/${day}/${id}`]: { uid: me.uid, name: me.name.slice(0, 40) || 'Player', text: body, at: Date.now() },
      [`towns/${townId}/chatAt/${me.uid}`]: serverTimestamp(),
    });
    return true;
  } catch (e) {
    console.warn('[studyverse] town chat', e);
    return false;
  }
}

/** Mine, or anyone's if I'm the owner or a moderator. */
export async function removeTownChat(m: TownMsg) {
  const { townId } = town.getState();
  if (db && townId) await remove(ref(db, `towns/${townId}/chat/${m.day}/${m.id}`)).catch(() => {});
}

/** Moderators: stop someone posting for an hour. */
export async function silence(uid: string, hours = 1) {
  const { townId } = town.getState();
  if (db && townId) await set(ref(db, `towns/${townId}/silenced/${uid}`), Date.now() + hours * 3600_000).catch(() => {});
}

/** Report a message to the town's moderators (read in the console). */
export async function reportMsg(m: TownMsg, why = 'Town chat message') {
  const { townId, me } = town.getState();
  if (!db || !me) return;
  await set(push(ref(db, 'reports')), { by: me.uid, about: m.uid, where: `town ${townId} chat: ${m.text}`.slice(0, 120), why, at: Date.now() }).catch(() => {});
}
