import { createStore } from 'zustand/vanilla';
import { limitToLast, onValue, push, query, ref, remove, serverTimestamp, update, type Unsubscribe } from 'firebase/database';
import { db, type Me } from './firebase';
import { friends } from './friends';
import { bus } from '../game/events';

// Private chats between two friends (the rules only let friends write, and a block stops it).
//   dms/<uidA>_<uidB>/<id>  { from, text, at }   the two uids in alphabetical order
//   dmAt/<me>               now                   set with every message: at most one a second
//   inbox/<friend>/<me>     at                    "you have a new message", cleared when they open the chat

export const DM_MAX = 500;
const SHOW = 60; // messages loaded for an open chat

export interface Dm {
  id: string;
  from: string;
  text: string;
  at: number;
}

interface DmState {
  /** The friend whose chat is open, or null. */
  open: string | null;
  messages: Dm[];
  /** Friends with a message I haven't seen: uid -> when they wrote. */
  unread: Record<string, number>;
}

export const dms = createStore<DmState>(() => ({ open: null, messages: [], unread: {} }));

export const pairId = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`);

let me: string | null = null;
let stop: Unsubscribe[] = [];
let stopThread: Unsubscribe | null = null;

/** Follow my inbox: called when I sign in. */
export function startDms(who: Me) {
  stopDms();
  if (!db) return;
  me = who.uid;
  const since = Date.now();
  stop.push(
    onValue(ref(db, `inbox/${who.uid}`), (snap) => {
      const v = (snap.val() as Record<string, number> | null) ?? {};
      const s = dms.getState();
      const f = friends.getState();
      const unread: Record<string, number> = {};
      for (const [uid, at] of Object.entries(v)) {
        if (uid === s.open) {
          void clearInbox(uid); // already reading it
          continue;
        }
        unread[uid] = Number(at) || 0;
        const fresh = unread[uid] > since && unread[uid] !== s.unread[uid];
        if (fresh && !f.muted.includes(uid)) {
          const name = f.friends.find((x) => x.uid === uid)?.name ?? 'A friend';
          bus.emit('toast', `New message from ${name}.`);
        }
      }
      dms.setState({ unread });
    }),
  );
}

export function stopDms() {
  closeChat();
  stop.forEach((f) => f());
  stop = [];
  me = null;
  dms.setState({ open: null, messages: [], unread: {} });
}

function clearInbox(uid: string) {
  if (!db || !me) return Promise.resolve();
  return remove(ref(db, `inbox/${me}/${uid}`)).catch(() => {});
}

/** Open the chat with a friend: shows the latest messages and keeps them coming. */
export function openChat(uid: string) {
  closeChat();
  if (!db || !me) return;
  const unread = { ...dms.getState().unread };
  delete unread[uid];
  dms.setState({ open: uid, messages: [], unread });
  void clearInbox(uid);
  stopThread = onValue(query(ref(db, `dms/${pairId(me, uid)}`), limitToLast(SHOW)), (snap) => {
    const v = (snap.val() as Record<string, Omit<Dm, 'id'>> | null) ?? {};
    const messages = Object.entries(v)
      .map(([id, m]) => ({ id, from: String(m.from), text: String(m.text ?? '').slice(0, DM_MAX), at: Number(m.at) || 0 }))
      .sort((a, b) => a.at - b.at);
    dms.setState({ messages });
  });
}

export function closeChat() {
  stopThread?.();
  stopThread = null;
  if (dms.getState().open) dms.setState({ open: null, messages: [] });
}

/** Send a message to the open chat's friend. False when refused (too fast, no longer friends, or blocked). */
export async function sendDm(text: string): Promise<boolean> {
  const to = dms.getState().open;
  const body = text.replace(/\s+/g, ' ').trim().slice(0, DM_MAX);
  if (!db || !me || !to || !body) return false;
  const id = push(ref(db, `dms/${pairId(me, to)}`)).key!;
  try {
    await update(ref(db), {
      [`dms/${pairId(me, to)}/${id}`]: { from: me, text: body, at: Date.now() },
      [`dmAt/${me}`]: serverTimestamp(),
      [`inbox/${to}/${me}`]: Date.now(),
    });
    return true;
  } catch (e) {
    console.warn('[studyverse] message', e);
    return false;
  }
}

/** Take back one of my own messages. */
export async function unsendDm(id: string) {
  const to = dms.getState().open;
  if (db && me && to) await remove(ref(db, `dms/${pairId(me, to)}/${id}`)).catch(() => {});
}
