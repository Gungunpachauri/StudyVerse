import { useEffect, useState } from 'react';
import { bus } from '../game/events';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { firebaseConfigured, inviteFromUrl, inviteLink, joinIsland, signIn, signOutPlayer, watchMe, type Me, type Seat } from '../net/firebase';
import { startTogether, stopTogether, together } from '../net/together';
import { startCloud, stopCloud } from '../net/cloudSave';
import { startFriends, stopFriends } from '../net/friends';
import { startDms, stopDms } from '../net/dms';
import { clearInviteFromUrl, inviteFromUrl as townInviteFromUrl, startTown, stopTown, town, townsEnabled } from '../net/town';

const NOT_JOINED = {
  'need-invite': 'This island is private. Ask your partner for their invite link.',
  full: 'This island already has two players.',
  'bad-invite': 'That invite link did not work. Ask your partner to copy it again.',
};

/** Who is signed in and their seat on the island: kept here so the menu's buttons can show it whenever they open. */
const session = createStore<{ me: Me | null; seat: Seat | null }>(() => ({ me: null, seat: null }));
const setMe = (me: Me | null) => session.setState({ me });
const setSeat = (seat: Seat | null) => session.setState({ seat });

/** Follows sign-in for the whole visit and connects me to my town (or our island). It is always mounted, apart from
 *  the menu, so a reload brings me straight back and opening the menu never reconnects. */
export function AccountSession() {
  const invited = townsEnabled ? !!townInviteFromUrl() : !!inviteFromUrl();
  useEffect(
    () =>
      watchMe(async (m) => {
        setMe(m);
        setSeat(null);
        if (townsEnabled) {
          // Towns (test town for now): find my town; an invite link opens the town panel to join.
          if (!m) {
            stopCloud();
            stopFriends();
            stopDms();
            stopTown();
            return;
          }
          // My account and cloud save first, so the town sees my latest look and progress.
          await startCloud(m);
          startFriends(m);
          startDms(m);
          await startTown(m).catch((e) => console.warn('[studyverse] town', e));
          // An invite opens the town panel to join, unless I'm already in that town (an old link opened again).
          const inv = townInviteFromUrl();
          if (inv && town.getState().townId !== inv.townId) bus.emit('open-town');
          else if (inv) clearInviteFromUrl();
          return;
        }
        if (!m) return;
        try {
          const r = await joinIsland(m);
          if (!r.seat) {
            bus.emit('toast', NOT_JOINED[r.reason]);
            return;
          }
          setSeat(r.seat);
          if (invited && r.seat === 'two') bus.emit('toast', 'You joined the island! Your partner will see you whenever you are both online.');
          startTogether(m, r.seat);
        } catch (e) {
          console.warn('[studyverse] join', e);
          const msg = String(e).toLowerCase();
          if (msg.includes('permission')) {
            bus.emit('toast', 'The shared island is locked: Firebase refused access. Publish the database rules (Realtime Database, Rules tab), then refresh.');
          } else {
            bus.emit('toast', `Could not reach the shared island (${String(e).slice(0, 80)}). Try refreshing.`);
          }
        }
      }),
    [invited],
  );
  return null;
}

/** Sign-in and invite buttons in the menu. Signing in is optional; it unlocks playing together. */
export function Account() {
  const { me, seat } = useStore(session);
  const partnerJoined = useStore(together, (s) => !!s.partner);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const invited = townsEnabled ? !!townInviteFromUrl() : !!inviteFromUrl();

  if (!firebaseConfigured) return null;

  if (!me) {
    return (
      <button
        className={invited ? 'primary' : undefined}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await signIn();
          } catch (e) {
            if (!String(e).includes('popup-closed')) bus.emit('toast', 'Sign-in did not finish. Please try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Signing in...' : invited ? 'Join with Google' : 'Sign in with Google'}
      </button>
    );
  }

  return (
    <>
      {townsEnabled && <button onClick={() => bus.emit('open-town')}>Town</button>}
      {seat === 'one' && !partnerJoined && (
        <button
          onClick={async () => {
            const link = await inviteLink();
            await navigator.clipboard.writeText(link).catch(() => prompt('Copy this link and send it to your partner:', link));
            bus.emit('toast', 'Invite link copied. Send it to your partner; only one person can join with it.');
          }}
        >
          Invite partner
        </button>
      )}
      <span className="account">
        <button className="ghost" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {me.name.split(' ')[0]}
        </button>
        {menu && (
          <span className="account-menu">
            <small>{townsEnabled ? (import.meta.env.MODE === 'town' ? 'Test town' : 'In town') : seat === 'one' ? 'Player one' : seat === 'two' ? 'Player two' : 'Not on the island yet'}</small>
            <button
              onClick={() => {
                setMenu(false);
                stopTogether();
                if (townsEnabled) stopTown();
                signOutPlayer();
              }}
            >
              Sign out
            </button>
          </span>
        )}
      </span>
    </>
  );
}
