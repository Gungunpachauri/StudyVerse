import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, ref, set, update } from 'firebase/database';

// Firebase is only used for the two-player features. The game keeps working without it (offline, or before sign-in).

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** False when .env.local is missing, for example on a fresh checkout. */
export const firebaseConfigured = !!config.apiKey && !!config.databaseURL;

const app = firebaseConfigured ? initializeApp(config) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getDatabase(app) : null;

// The test town (`npm run dev:town` with `npm run emulators`) uses the Firebase emulator on this computer:
// pretend Google accounts and a throwaway database, never the live project. Dev builds only.
if (import.meta.env.DEV && env.VITE_FIREBASE_EMULATOR === '1' && auth && db) {
  // The emulator runs on the computer serving this page, so a phone on the same Wi-Fi reaches it too.
  const host = location.hostname === 'localhost' ? '127.0.0.1' : location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectDatabaseEmulator(db, host, 9000);
  // Testing helper: __signInAs('Aisha') signs in a pretend player (same name, same player every time).
  const a = auth;
  (window as unknown as { __signInAs: (name: string) => Promise<string> }).__signInAs = async (name: string) => {
    const sub = `pretend-${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const cred = GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, name, email_verified: true }));
    return (await signInWithCredential(a, cred)).user.uid;
  };
}

export interface Me {
  uid: string;
  name: string;
  photo: string | null;
}

const toMe = (u: User): Me => ({ uid: u.uid, name: u.displayName ?? 'Player', photo: u.photoURL });

/** Calls back with the signed-in player, or null. Returns an unsubscribe function. */
export function watchMe(cb: (me: Me | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (u) => cb(u ? toMe(u) : null));
}

export async function signIn(): Promise<void> {
  if (!auth) throw new Error('Firebase is not configured. Add .env.local.');
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    // Some phone browsers block the pop-up: sign in on a full page instead (it comes back to this page, invite and
    // all, and the sign-in watcher picks it up).
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-environment') {
      await signInWithRedirect(auth, new GoogleAuthProvider());
      return;
    }
    throw e;
  }
}

export async function signOutPlayer(): Promise<void> {
  if (auth) await signOut(auth);
}

export type Seat = 'one' | 'two';
export type JoinResult = { seat: Seat; partnerJoined: boolean } | { seat: null; reason: 'need-invite' | 'full' | 'bad-invite' };

/** The invite code from a shared link (?join=CODE), if this page was opened from one. */
export function inviteFromUrl(): string | null {
  return new URLSearchParams(location.search).get('join');
}

function clearInviteFromUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('join');
  history.replaceState(null, '', url);
}

function newCode(): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % abc.length]).join('');
}

/**
 * Takes this player's seat on the island. The first person ever to sign in becomes player one and gets an
 * invite link; only someone who opens that link can become player two. After that the island is closed.
 * Database rules (database.rules.json) enforce the same thing on the server.
 */
export async function joinIsland(me: Me): Promise<JoinResult> {
  if (!db) throw new Error('Firebase is not configured.');
  const members = (await get(ref(db, 'members'))).val() as { one?: string; two?: string } | null;
  const one = members?.one;
  const two = members?.two;
  if (one === me.uid) return { seat: 'one', partnerJoined: !!two };
  if (two === me.uid) return { seat: 'two', partnerJoined: true };

  if (!one) {
    await set(ref(db, 'members/one'), me.uid);
    await set(ref(db, 'invite/code'), newCode());
    return { seat: 'one', partnerJoined: false };
  }
  if (two) return { seat: null, reason: 'full' };

  const code = inviteFromUrl();
  if (!code) return { seat: null, reason: 'need-invite' };
  try {
    await update(ref(db), { 'members/two': me.uid, [`joinCodes/${me.uid}`]: code });
  } catch {
    return { seat: null, reason: 'bad-invite' };
  }
  clearInviteFromUrl();
  return { seat: 'two', partnerJoined: true };
}

/** The link player one sends to their partner. */
export async function inviteLink(): Promise<string> {
  if (!db) throw new Error('Firebase is not configured.');
  const code = (await get(ref(db, 'invite/code'))).val() as string;
  const url = new URL(location.origin + location.pathname);
  url.searchParams.set('join', code);
  return url.toString();
}

