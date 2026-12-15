import { get, onValue, ref, set, update, type Unsubscribe } from 'firebase/database';
import { db, type Me } from './firebase';
import { fresh, gameStore } from '../store/store';
import type { SaveData } from '../store/types';

// My account and my save in the cloud, so progress follows me to every device (towns only for now).
//   accounts/<uid>  { name, createdAt }            made the first time I sign in
//   profiles/<uid>  { name, look }                 what other players see of me anywhere
//   saves/<uid>     { ...my save, savedAt, device } the whole game save; the newest copy wins
// The local save (localStorage) still works offline; it is uploaded a few seconds after each change.

const DEVICE_KEY = 'studyverse-device';
const OWNER_KEY = 'studyverse-save-owner'; // which account this device's save belongs to
const STAMP_KEY = 'studyverse-saved-at'; // when this device's save last changed
const BACKUP_KEY = 'studyverse-save-backup'; // the copy that lost, kept in case
const UPLOAD_MS = 3000;

type CloudSave = SaveData & { savedAt: number; device: string };

const device = (() => {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 12);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
})();
const stamp = () => Number(localStorage.getItem(STAMP_KEY) ?? 0);

const opts = () => gameStore.persist.getOptions();
/** My save as plain data (Firebase refuses `undefined`). */
const localSave = (): SaveData => JSON.parse(JSON.stringify(opts().partialize!(gameStore.getState()))) as SaveData;
/** A save with no progress yet: safe to replace without asking. */
const untouched = (s: SaveData) => !s.xp && !s.sessions?.length && !s.subjects?.length;

let stop: Unsubscribe[] = [];
let timer: number | undefined;
let applying = false;
let uid: string | null = null;

// Note when this device's save last changed, signed in or not (to tell which copy is newer).
gameStore.subscribe(() => {
  if (!applying) localStorage.setItem(STAMP_KEY, String(Date.now()));
});

/** Put a cloud save into the game. Firebase drops empty lists and nulls, so missing parts start from a fresh save. */
function apply(cloud: CloudSave) {
  const { savedAt, device: _d, ...data } = cloud;
  let save = data as SaveData;
  const o = opts();
  if ((save.version ?? 0) < (o.version ?? 0) && o.migrate) save = o.migrate(save, save.version ?? 0) as SaveData;
  applying = true;
  try {
    gameStore.setState(o.merge!(save, { ...gameStore.getState(), ...fresh() }) as never);
  } finally {
    applying = false;
  }
  localStorage.setItem(STAMP_KEY, String(savedAt));
}

async function upload() {
  timer = undefined;
  if (!db || !uid) return;
  const body: CloudSave = { ...localSave(), savedAt: stamp() || Date.now(), device };
  await set(ref(db, `saves/${uid}`), body).catch((e) => console.warn('[studyverse] cloud save', e));
}
function flush() {
  if (timer !== undefined) {
    clearTimeout(timer);
    void upload();
  }
}
const onHide = () => document.visibilityState === 'hidden' && flush();

/** Make my account the first time, and keep my public profile up to date. */
async function ensureAccount(me: Me) {
  if (!db) return;
  const a = await get(ref(db, `accounts/${me.uid}`));
  if (!a.exists()) await set(ref(db, `accounts/${me.uid}`), { name: me.name.slice(0, 40) || 'Player', createdAt: Date.now() });
  const look = gameStore.getState().look;
  await update(ref(db, `profiles/${me.uid}`), { name: me.name.slice(0, 40) || 'Player', ...(look ? { look } : {}) });
}

/**
 * Pick which save to play with when I sign in: the newest of this device's and the cloud's. A save with no progress
 * never wins over one with progress; the copy that loses is kept on this device (studyverse-save-backup).
 */
async function reconcile(me: Me) {
  if (!db) return;
  const cloud = (await get(ref(db, `saves/${me.uid}`))).val() as CloudSave | null;
  const local = localSave();
  const backup = (s: object) => localStorage.setItem(BACKUP_KEY, JSON.stringify(s));
  if (!cloud) {
    // First sign-in anywhere: this device's progress becomes the account's.
  } else if (untouched(local)) {
    apply(cloud);
  } else if (untouched(cloud)) {
    // The account has no progress yet: keep this device's.
  } else if (cloud.savedAt > stamp()) {
    backup({ ...local, savedAt: stamp() });
    apply(cloud);
  } else if (localStorage.getItem(OWNER_KEY) !== me.uid) {
    backup(cloud); // this device played more recently, but its save came from elsewhere: keep the account's copy too
  }
  if (!stamp()) localStorage.setItem(STAMP_KEY, String(Date.now()));
  localStorage.setItem(OWNER_KEY, me.uid);
  await upload();
}

/** Start following my account: called when I sign in. */
export async function startCloud(me: Me) {
  stopCloud();
  if (!db) return;
  uid = me.uid;
  try {
    await ensureAccount(me);
    await reconcile(me);
  } catch (e) {
    console.warn('[studyverse] account', e);
    return;
  }
  if (uid !== me.uid) return; // signed out meanwhile
  // Every change: note the time, and upload a few seconds later (one upload for a burst of changes).
  stop.push(
    gameStore.subscribe((s, prev) => {
      if (applying) return;
      if (s.look !== prev.look && s.look && db) void update(ref(db, `profiles/${me.uid}`), { look: s.look }).catch(() => {});
      if (timer === undefined) timer = window.setTimeout(() => void upload(), UPLOAD_MS);
    }),
  );
  // Another device saved something newer (both open at once): take it.
  stop.push(
    onValue(ref(db, `saves/${me.uid}`), (snap) => {
      const c = snap.val() as CloudSave | null;
      if (c && c.device !== device && c.savedAt > stamp() && timer === undefined) apply(c);
    }),
  );
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  stop.push(() => {
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
  });
}

/** Stop following my account (signed out). The local save stays on this device. */
export function stopCloud() {
  flush();
  stop.forEach((f) => f());
  stop = [];
  uid = null;
}
