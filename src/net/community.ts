import { createStore } from 'zustand/vanilla';
import { onValue, push, ref, remove, set, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { town } from './town';
import { live } from './townLive';
import { dayKey } from '../logic/time';

// Clubs, events on the noticeboard, and study stamps, for the town I'm in.
//   towns/<t>/clubs/<id>    { by, name, title, about, meets, at, members/<uid> }
//   towns/<t>/events/<id>   { by, name, title, at, place, going/<uid> }
//   towns/<t>/stamps/<to>/<from>/<day>  { name, what, at }   one a day from each person; the receiver can say no

export interface Club {
  id: string;
  by: string;
  name: string;
  title: string;
  about: string;
  meets: string;
  members: string[];
}
export interface TownEvent {
  id: string;
  by: string;
  name: string;
  title: string;
  at: number;
  place: string;
  going: string[];
}
export interface Stamp {
  from: string;
  day: string;
  name: string;
  what: string;
  at: number;
}
interface CommunityState {
  clubs: Club[];
  events: TownEvent[];
  /** Stamps I was given. */
  stamps: Stamp[];
}
export const community = createStore<CommunityState>(() => ({ clubs: [], events: [], stamps: [] }));

let stop: Unsubscribe[] = [];
let watching = '';
const keys = (o: unknown) => Object.keys((o as object | null) ?? {});

function watch() {
  const { townId, me } = town.getState();
  const key = townId && me ? `${townId}/${me.uid}` : '';
  if (key === watching) return;
  watching = key;
  stop.forEach((f) => f());
  stop = [];
  community.setState({ clubs: [], events: [], stamps: [] });
  if (!key || !db || !me) return;
  const T = `towns/${townId}`;
  stop.push(
    onValue(ref(db, `${T}/clubs`), (snap) => {
      const v = (snap.val() as Record<string, Omit<Club, 'id' | 'members'> & { members?: object }> | null) ?? {};
      community.setState({ clubs: Object.entries(v).map(([id, c]) => ({ id, by: c.by, name: c.name, title: c.title, about: c.about ?? '', meets: c.meets ?? '', members: keys(c.members) })) });
    }),
  );
  stop.push(
    onValue(ref(db, `${T}/events`), (snap) => {
      const v = (snap.val() as Record<string, Omit<TownEvent, 'id' | 'going'> & { going?: object }> | null) ?? {};
      const events = Object.entries(v)
        .map(([id, e]) => ({ id, by: e.by, name: e.name, title: e.title, at: e.at, place: e.place ?? '', going: keys(e.going) }))
        .filter((e) => e.at > Date.now() - 3 * 3600_000)
        .sort((a, b) => a.at - b.at);
      community.setState({ events });
    }),
  );
  stop.push(
    onValue(ref(db, `${T}/stamps/${me.uid}`), (snap) => {
      const v = (snap.val() as Record<string, Record<string, { name: string; what?: string; at: number }>> | null) ?? {};
      const stamps = Object.entries(v)
        .flatMap(([from, days]) => Object.entries(days).map(([day, s]) => ({ from, day, name: s.name, what: s.what ?? '', at: s.at })))
        .filter((s) => !live.getState().blocked.includes(s.from))
        .sort((a, b) => b.at - a.at);
      community.setState({ stamps });
    }),
  );
}
town.subscribe(watch);

const ctx = () => {
  const { townId, me } = town.getState();
  return db && townId && me ? { d: db, T: `towns/${townId}`, me } : null;
};
const ok = (p: Promise<unknown>) => p.then(() => true).catch((e) => (console.warn('[studyverse] community', e), false));

export function startClub(title: string, about: string, meets: string) {
  const c = ctx();
  if (!c) return Promise.resolve(false);
  return ok(set(push(ref(c.d, `${c.T}/clubs`)), { by: c.me.uid, name: c.me.name.slice(0, 40) || 'Player', title: title.trim().slice(0, 40), about: about.trim().slice(0, 120), meets: meets.trim().slice(0, 60), at: Date.now(), members: { [c.me.uid]: true } }));
}
export function joinClub(id: string, on: boolean) {
  const c = ctx();
  return c ? ok(set(ref(c.d, `${c.T}/clubs/${id}/members/${c.me.uid}`), on ? true : null)) : Promise.resolve(false);
}
export function closeClub(id: string) {
  const c = ctx();
  return c ? ok(remove(ref(c.d, `${c.T}/clubs/${id}`))) : Promise.resolve(false);
}

export function addEvent(title: string, at: number, place: string) {
  const c = ctx();
  if (!c) return Promise.resolve(false);
  return ok(set(push(ref(c.d, `${c.T}/events`)), { by: c.me.uid, name: c.me.name.slice(0, 40) || 'Player', title: title.trim().slice(0, 60), at, place: place.trim().slice(0, 40), going: { [c.me.uid]: true } }));
}
export function goingTo(id: string, on: boolean) {
  const c = ctx();
  return c ? ok(set(ref(c.d, `${c.T}/events/${id}/going/${c.me.uid}`), on ? true : null)) : Promise.resolve(false);
}
export function cancelEvent(id: string) {
  const c = ctx();
  return c ? ok(remove(ref(c.d, `${c.T}/events/${id}`))) : Promise.resolve(false);
}

/** Give someone today's study stamp (one a day each). */
export function giveStamp(to: string, what = '') {
  const c = ctx();
  if (!c) return Promise.resolve(false);
  return ok(set(ref(c.d, `${c.T}/stamps/${to}/${c.me.uid}/${dayKey(Date.now())}`), { name: c.me.name.slice(0, 40) || 'Player', what: what.slice(0, 40), at: Date.now() }));
}
/** Quietly say no to a stamp (the giver isn't told). */
export function dropStamp(s: Stamp) {
  const c = ctx();
  return c ? ok(remove(ref(c.d, `${c.T}/stamps/${c.me.uid}/${s.from}/${s.day}`))) : Promise.resolve(false);
}
