import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { bus, setTitleUp } from '../game/events';
import { signIn, watchMe } from '../net/firebase';
import { inviteFromUrl, myHousehold, town, townsEnabled } from '../net/town';
import { touch } from './Hud';
import { Modal } from './Modal';
import { game } from '../store/store';

// The starting page: a title page over the live town every time the game opens (not during a study session, so a
// reload sits you straight back down). Signed out it offers Join with Google (with the invite, if there is one);
// signed in, Play. A new player then gets, once they have a house and a plot, their character and a short how-to
// (once per device). The town panel does the joining in between, as it always has.

const DONE_KEY = 'studyverse-welcomed';
const done = () => localStorage.getItem(DONE_KEY) === '1';
const markDone = () => localStorage.setItem(DONE_KEY, '1');

type Stage = 'hello' | 'back' | 'look' | 'after-look' | 'how' | null;

/** `blocked`: another panel is open, so wait (the stage is kept). `onLook` opens the look panel. */
export function FirstVisit({ blocked, onLook }: { blocked: boolean; onLook: () => void }) {
  const [stage, setStage] = useState<Stage>(null);
  const [busy, setBusy] = useState(false);
  const invited = townsEnabled && !!inviteFromUrl();
  const s = useStore(town);
  const settled = !!s.me && !s.loading && !!myHousehold(s)?.plot;

  const [name, setName] = useState('');
  // When the game opens: the title page, signed in or out, unless a study session is running.
  useEffect(() => {
    if (!townsEnabled) return;
    let first = true;
    return watchMe((m) => {
      if (first && !game().active) setStage(m ? 'back' : 'hello');
      else if (m) setStage((st) => (st === 'hello' ? null : st));
      if (m) setName(m.name.split(' ')[0] ?? '');
      first = false;
    });
  }, []);

  // Moved in (a house on a plot) for the first time on this device: the character, then the how-to.
  useEffect(() => {
    if (townsEnabled && settled && !done() && stage === null) setStage('look');
  }, [settled, stage]);

  // Back from the look panel: the how-to.
  useEffect(() => {
    if (stage === 'after-look' && !blocked) setStage('how');
  }, [stage, blocked]);

  // The town behind the starting page shows its scenic view while the page is up.
  const titleUp = townsEnabled && !blocked && (stage === 'hello' || stage === 'back');
  useEffect(() => {
    setTitleUp(titleUp);
    return () => setTitleUp(false);
  }, [titleUp]);

  if (!townsEnabled || blocked || !stage || stage === 'after-look') return null;

  if (stage === 'hello' || stage === 'back') {
    const back = stage === 'back';
    const join = async () => {
      setBusy(true);
      try {
        await signIn();
        // The town panel takes it from here: joining with the invite, a house, a plot.
        bus.emit('open-town');
      } catch (e) {
        if (!String(e).includes('popup-closed')) bus.emit('toast', 'Sign-in did not finish. Please try again.');
      } finally {
        setBusy(false);
      }
    };
    const later = () => setStage(null);
    // A title page over the live town (the game keeps running behind it), not a card.
    return (
      <section className="title-page" role="dialog" aria-modal="true" aria-label="Welcome to Studyverse" onKeyDown={(e) => e.key === 'Escape' && later()}>
        <div className="title-copy">
          <p className="title-kicker">
            {back ? `Welcome back${name ? `, ${name}` : ''}` : invited ? "You're invited · an invite-only town" : 'Invite-only towns · study together'}
          </p>
          <h1 className="title-name">Studyverse</h1>
          <p className="title-lead">
            A cosy pixel town where real focus sessions power the world. Study at any seat, and your sessions light lanterns, fill the pond with lilies and put
            stars over the hill, together with your neighbours.
          </p>
          {!invited && !back && (
            <p className="title-note">Towns are invite-only: open the invite link a friend sent you to move in. Until then, have a look around.</p>
          )}
          <div className="title-actions">
            {back ? (
              <button className="title-btn go" onClick={later} autoFocus>
                Play <span aria-hidden="true">▶</span>
              </button>
            ) : (
              <button className="title-btn go" disabled={busy} onClick={join} autoFocus>
                {busy ? 'Signing in...' : invited ? 'Join with Google' : 'Sign in with Google'} <span aria-hidden="true">▶</span>
              </button>
            )}
            {!back && (
              <button className="title-btn" onClick={later}>
                Look around first
              </button>
            )}
          </div>
          {invited && !back && <p className="title-note">Only people with an invite can come in. You can sign in later from the menu (top right).</p>}
        </div>
      </section>
    );
  }

  if (stage === 'look') {
    return (
      <Modal title="Make your character" onClose={() => setStage('how')}>
        <p className="lead">You have a house in town now. Before you head out, pick how you look: everyone in town will see you like this.</p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              setStage('after-look');
              onLook();
            }}
          >
            Choose my look
          </button>
          <button onClick={() => setStage('how')}>Later</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="How it works"
      onClose={() => {
        markDone();
        setStage(null);
      }}
    >
      <ul className="how-list">
        <li>
          <b>Walk</b> {touch ? 'with the joystick (bottom left).' : 'with the arrow keys or WASD.'}
        </li>
        <li>
          <b>{touch ? 'Act' : 'E'}</b> sits you down, opens things, and knocks on doors.
        </li>
        <li>
          <b>Study</b> at any seat in town: a finished session powers the town (lilies on the pond, stars over the hill, coins in the town jar).
        </li>
        <li>
          <b>Breaks are always fine.</b> Nothing here wilts or goes away.
        </li>
      </ul>
      <div className="actions">
        <button
          className="primary"
          onClick={() => {
            markDone();
            setStage(null);
          }}
        >
          Let's go
        </button>
      </div>
    </Modal>
  );
}
