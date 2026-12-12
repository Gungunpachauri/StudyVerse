import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { bus } from '../game/events';
import { town } from '../net/town';
import {
  deleteMail,
  deleteNotice,
  firstName,
  letIn,
  live,
  NOTE_MAX,
  notNow,
  postNotice,
  sendMail,
  setBlocked,
  setMuted,
  studiedToday,
  townGoal,
} from '../net/townLive';
import { Modal } from './Modal';
import { useNow } from './useNow';

// Town screens (steps 5-7): the noticeboard, mailboxes, knocks at my door, and the people list with mute and block.

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const when = (at: number) => {
  const min = Math.round((Date.now() - at) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const PLACE_NAME: Record<string, string> = { street: 'out in the town', library: 'in the library', cafe: 'in the café' };
const placeText = (place: string | null) => (!place ? '' : place.startsWith('house-') ? 'at a house' : (PLACE_NAME[place] ?? ''));

/** The town goal: everyone's focus this week, toward the fountain. */
export function GoalBar() {
  const s = useStore(live);
  const t = useStore(town);
  const g = townGoal(s, t);
  const pct = Math.min(100, (g.done / g.target) * 100);
  return (
    <div className="goal">
      <p className="small">
        <b>Town goal:</b> {hm(g.done)} of {hm(g.target)} of focus this week. {g.done >= g.target ? 'The fountain is flowing!' : 'The fountain flows when the town gets there together.'}
      </p>
      <span className="bar" aria-label={`Town goal ${Math.round(pct)}% done`}>
        <i style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

/** The noticeboard in the town square: the goal, who studied today, and notes anyone can pin up. */
export function NoticePanel({ onClose }: { onClose: () => void }) {
  const s = useStore(live);
  const t = useStore(town);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const me = t.me?.uid;
  const isOwner = t.info?.owner === me;
  const studied = t.members.filter((m) => studiedToday(m.uid));
  const notices = s.notices.filter((n) => !s.blocked.includes(n.uid));

  if (!t.townId) {
    return (
      <Modal title="Noticeboard" onClose={onClose}>
        <p className="lead">Join a town from the Town menu to see its noticeboard.</p>
      </Modal>
    );
  }
  return (
    <Modal title={`${t.info?.name ?? 'Town'} noticeboard`} onClose={onClose}>
      <GoalBar />
      <p className="small">
        <b>Studied today:</b> {studied.length ? studied.map((m) => (m.uid === me ? 'you' : firstName(m.name))).join(', ') : 'nobody yet. Be the first!'}
      </p>
      <h3>Notes</h3>
      <form
        className="note-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          try {
            if (await postNotice(text)) setText('');
          } catch {
            bus.emit('toast', 'The note did not stick. Try again in a moment.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <input value={text} maxLength={NOTE_MAX} onChange={(e) => setText(e.target.value)} placeholder="Pin a note for the town: a study plan, a hello..." aria-label="New note" />
        <button className="primary" disabled={busy || !text.trim()}>
          Pin it
        </button>
      </form>
      <ul className="notes">
        {notices.map((n) => (
          <li key={n.id}>
            <p>{n.text}</p>
            <small className="muted">
              {n.uid === me ? 'You' : firstName(n.name)}, {when(n.at)}
              {(n.uid === me || isOwner) && (
                <button className="ghost small" onClick={() => deleteNotice(n.id).catch(() => {})}>
                  Take down
                </button>
              )}
            </small>
          </li>
        ))}
        {!notices.length && <li className="muted">No notes yet.</li>}
      </ul>
    </Modal>
  );
}

/** A mailbox: '' is mine (read and clear notes), a household id leaves that house a note. */
export function MailPanel({ hh, onClose }: { hh: string; onClose: () => void }) {
  const s = useStore(live);
  const t = useStore(town);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!hh) {
    return (
      <Modal title="Your mailbox" onClose={onClose}>
        {s.mail.length ? (
          <ul className="notes">
            {s.mail.map((m) => (
              <li key={m.id}>
                <p>{m.text}</p>
                <small className="muted">
                  From {firstName(m.name)}, {when(m.at)}
                  <button className="ghost small" onClick={() => deleteMail(m.id).catch(() => {})}>
                    Throw away
                  </button>
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="lead">Your mailbox is empty. Neighbours can leave notes here, even while you are away.</p>
        )}
      </Modal>
    );
  }
  const house = t.households[hh];
  return (
    <Modal title={`A note for ${house?.name ?? 'your neighbours'}`} onClose={onClose}>
      <p className="lead">They will find it in their mailbox, even if nobody is home right now.</p>
      <form
        className="note-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          try {
            if (await sendMail(hh, text)) {
              bus.emit('toast', `Your note is in ${house?.name ?? 'their'} mailbox.`);
              onClose();
            }
          } catch {
            bus.emit('toast', 'The note did not fit in the mailbox. Try again in a moment.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <textarea value={text} maxLength={NOTE_MAX} rows={3} onChange={(e) => setText(e.target.value)} placeholder="Good luck with your exam! ..." aria-label="Your note" />
        <button className="primary" disabled={busy || !text.trim()}>
          Post it
        </button>
      </form>
    </Modal>
  );
}

/** Someone is knocking at my house: let them in, or not now. */
export function KnockCard() {
  const knocks = useStore(live, (s) => s.knocks);
  useNow(30_000, knocks.length > 0);
  const k = knocks[0];
  if (!k) return null;
  return (
    <div className="knock-card" role="alert">
      <p>
        <b>{firstName(k.name)}</b> is knocking at your door.
      </p>
      <div className="actions">
        <button
          className="primary"
          onClick={() =>
            letIn(k.uid)
              .then(() => bus.emit('toast', `You let ${firstName(k.name)} in. They can visit for the next two hours.`))
              .catch(() => bus.emit('toast', 'That did not work. Try again.'))
          }
        >
          Let them in
        </button>
        <button className="ghost" onClick={() => notNow(k.uid).catch(() => {})}>
          Not now
        </button>
      </div>
    </div>
  );
}

/** Messages from the live town (a note arrived, someone let you in) become toasts. */
export function LiveNotes() {
  useEffect(
    () =>
      live.subscribe((s, prev) => {
        if (s.note && s.note !== prev.note) bus.emit('toast', s.note.text);
      }),
    [],
  );
  return null;
}

/** Everyone in the town: who is online and where, who studied today, and mute or block for each. */
export function PeopleList() {
  const s = useStore(live);
  const t = useStore(town);
  const me = t.me?.uid;
  const others = t.members.filter((m) => m.uid !== me);
  if (!others.length) return null;
  return (
    <>
      <h3>People</h3>
      <ul className="town-list people">
        {others.map((m) => {
          const p = s.people[m.uid];
          const muted = s.muted.includes(m.uid);
          const blocked = s.blocked.includes(m.uid);
          return (
            <li key={m.uid}>
              <span className={`dot${p?.online ? ' on' : ''}`} aria-hidden="true" />
              <b>{m.name}</b> <span className="muted">{p?.online ? `online, ${placeText(p.place)}` : 'offline'}</span>
              {studiedToday(m.uid) && <span className="tag">studied today</span>}
              <span className="people-tools">
                <button className="ghost small" aria-pressed={muted} onClick={() => setMuted(m.uid, !muted)}>
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <button className="ghost small" aria-pressed={blocked} onClick={() => setBlocked(m.uid, !blocked)}>
                  {blocked ? 'Unblock' : 'Block'}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint">Mute hides someone's chat bubbles. Block also hides them, their notes and their knocks, for you only.</p>
    </>
  );
}
