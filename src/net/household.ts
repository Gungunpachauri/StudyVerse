import { createStore } from 'zustand/vanilla';
import { onValue, push, ref, remove, set, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { myHousehold, town } from './town';
import { dayKey } from '../logic/time';

// My household's calendar and shared promises (residents only).
//   households/<hh>/calendar/<id>  { by, name, title, at, min }
//   households/<hh>/promises/<id>  { by, name, title, day, who/<uid>, kept/<uid> }
// A promise is kept when everyone who joined it kept their part: the house lantern lights for it.

export interface Plan {
  id: string;
  by: string;
  name: string;
  title: string;
  at: number;
  min: number;
}
export interface Promise_ {
  id: string;
  by: string;
  name: string;
  title: string;
  day: string;
  who: string[];
  kept: string[];
}
interface HouseState {
  hh: string | null;
  plans: Plan[];
  promises: Promise_[];
}
export const house = createStore<HouseState>(() => ({ hh: null, plans: [], promises: [] }));

export const lit = (p: Promise_) => p.who.length > 0 && p.who.every((u) => p.kept.includes(u));

let stop: Unsubscribe[] = [];
let watching = '';
const path = () => `towns/${town.getState().townId}/households/${house.getState().hh}`;

function watch() {
  const t = town.getState();
  const hh = myHousehold(t)?.id ?? null;
  const key = hh && t.townId ? `${t.townId}/${hh}` : '';
  if (key === watching) return;
  watching = key;
  stop.forEach((f) => f());
  stop = [];
  house.setState({ hh, plans: [], promises: [] });
  if (!key || !db) return;
  const base = `towns/${t.townId}/households/${hh}`;
  stop.push(
    onValue(ref(db, `${base}/calendar`), (snap) => {
      const v = (snap.val() as Record<string, Omit<Plan, 'id'>> | null) ?? {};
      // Plans that ended over a day ago drop off the list.
      const plans = Object.entries(v)
        .map(([id, p]) => ({ ...p, id }))
        .filter((p) => p.at + p.min * 60_000 > Date.now() - 86_400_000)
        .sort((a, b) => a.at - b.at);
      house.setState({ plans });
    }),
  );
  stop.push(
    onValue(ref(db, `${base}/promises`), (snap) => {
      const v = (snap.val() as Record<string, { by: string; name: string; title: string; day: string; who?: object; kept?: object }> | null) ?? {};
      const promises = Object.entries(v)
        .map(([id, p]) => ({ id, by: p.by, name: p.name, title: p.title, day: p.day, who: Object.keys(p.who ?? {}), kept: Object.keys(p.kept ?? {}) }))
        .sort((a, b) => b.day.localeCompare(a.day));
      house.setState({ promises });
    }),
  );
}
town.subscribe(watch);

const me = () => town.getState().me;

export async function addPlan(title: string, at: number, min: number): Promise<boolean> {
  const m = me();
  if (!db || !m || !house.getState().hh) return false;
  return set(push(ref(db, `${path()}/calendar`)), { by: m.uid, name: m.name.slice(0, 40) || 'Player', title: title.trim().slice(0, 60), at, min })
    .then(() => true)
    .catch(() => false);
}
export const removePlan = (id: string) => (db && house.getState().hh ? remove(ref(db, `${path()}/calendar/${id}`)).catch(() => {}) : Promise.resolve());

/** Make a promise for today (or a later day) and join it myself. */
export async function addPromise(title: string, day = dayKey(Date.now())): Promise<boolean> {
  const m = me();
  if (!db || !m || !house.getState().hh) return false;
  return set(push(ref(db, `${path()}/promises`)), { by: m.uid, name: m.name.slice(0, 40) || 'Player', title: title.trim().slice(0, 60), day, who: { [m.uid]: true } })
    .then(() => true)
    .catch(() => false);
}
export const joinPromise = (id: string) => (db && me() ? set(ref(db, `${path()}/promises/${id}/who/${me()!.uid}`), true).catch(() => {}) : Promise.resolve());
export const keepPromise = (id: string) => (db && me() ? set(ref(db, `${path()}/promises/${id}/kept/${me()!.uid}`), true).catch(() => {}) : Promise.resolve());
export const removePromise = (id: string) => (db && house.getState().hh ? remove(ref(db, `${path()}/promises/${id}`)).catch(() => {}) : Promise.resolve());
