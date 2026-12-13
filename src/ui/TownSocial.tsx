import { useEffect, useState } from 'react';
import { Face } from './Face';
import { useGame } from '../store/store';
import { houseSettings } from '../store/houseSettings';
import { useStore } from 'zustand';
import { bus } from '../game/events';
import { town } from '../net/town';
import {
  cancelGroup,
  deleteMail,
  deleteNotice,
  firstName,
  isCampfire,
  groupNow,
  groupOver,
  joinGroup,
  jarTotal,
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
import { GroupPlanForm, InviteSelect, startText } from './groupPlan';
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
  const jar = s.jar;
  const pct = Math.min(100, (g.done / g.target) * 100);
  return (
    <div className="goal">
      <p className="small">
        <b>Town goal:</b> {hm(g.done)} of {hm(g.target)} of focus this week. {g.done >= g.target ? 'The fountain is flowing!' : 'The fountain flows when the town gets there together.'}
      </p>
      <span className="bar" aria-label={`Town goal ${Math.round(pct)}% done`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <p className="small jar-line">Town jar this week: {jarTotal(jar)} coins</p>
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
      <div className="studied-today">
        <b>Studied today</b>
        {studied.length ? (
          <ul>
            {studied.map((m) => {
              const p = s.people[m.uid];
              return (
                <li key={m.uid} title={`${p?.today?.minutes ?? 0} min`}>
                  {p?.look ? <Face look={p.look} size={32} /> : <span className="face-blank">{firstName(m.name)[0]}</span>}
                  <small>{m.uid === me ? 'you' : firstName(m.name)}</small>
                </li>
              );
            })}
          </ul>
        ) : (
          <span className="small muted"> nobody yet. Be the first!</span>
        )}
      </div>
      <GroupBoard />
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
                  {m.group && <InvitedButton id={m.group} />}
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
  const settings = useStore(houseSettings);
  const focusing = useGame((s) => !!s.active);
  const k = knocks[0];
  // Knocks wait until the session ends (if I asked), and a shut door shows none.
  if (!k || settings.door === 'nobody' || (settings.holdKnocks && focusing)) return null;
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


/** Group sessions at the library's long table: plan one, say you're in, see who's coming. */
function GroupBoard() {
  const s = useStore(live);
  const me = useStore(town, (t) => t.me?.uid);
  const isOwner = useStore(town, (t) => t.info?.owner === t.me?.uid);
  useNow(30_000);
  const [reminding, setReminding] = useState(reminders);
  const groups = s.groups.filter((g) => !groupOver(g) && !s.blocked.includes(g.by));
  const names = (uids: string[]) => uids.map((u) => (u === me ? 'you' : firstName(s.people[u]?.name ?? 'someone'))).join(', ');

  return (
    <>
      <h3>Group sessions</h3>
      <p className="small muted">Study together on one timer: at the library's long table (up to six), or round the campfire on the shore (up to eight).</p>
      <GroupPlanForm />
      <ul className="notes">
        {groups.map((g) => {
          const going = g.going.includes(me ?? '');
          const cap = g.seats ?? 6;
          return (
            <li key={g.id} className={groupNow(g) ? 'now' : undefined}>
              <p>
                <b>{g.title}</b>
                {isCampfire(g) ? ' · at the campfire' : ''} · {groupNow(g) ? 'on now' : startText(g.at)} · {g.min} min · {g.going.length}/{cap} going
              </p>
              <small className="muted">
                {names(g.going)}
                {g.by !== me && (
                  <button className="ghost small" disabled={!going && g.going.length >= cap} onClick={() => joinGroup(g.id, !going).catch(() => {})}>
                    {going ? 'Leave' : "I'm in"}
                  </button>
                )}
                {!groupNow(g) && (
                  <button className="ghost small" aria-pressed={reminding.includes(g.id)} onClick={() => setReminding(toggleReminder(g.id))}>
                    {reminding.includes(g.id) ? 'Reminding you ✓' : 'Remind me'}
                  </button>
                )}
                {g.by === me && isCampfire(g) && <InviteSelect g={g} />}
                {(g.by === me || isOwner) && (
                  <button className="ghost small" onClick={() => cancelGroup(g.id).catch(() => {})}>
                    Cancel
                  </button>
                )}
              </small>
            </li>
          );
        })}
        {!groups.length && <li className="muted">Nothing planned yet. Plan one and see who joins.</li>}
      </ul>
    </>
  );
}

/** Messages from the live town (a note arrived, someone let you in) become toasts, and so does a group session I'm
 *  going to when it is about to start. */
export function LiveNotes() {
  useEffect(
    () =>
      live.subscribe((s, prev) => {
        if (s.note && s.note !== prev.note) bus.emit('toast', s.note.text);
      }),
    [],
  );
  const me = useStore(town, (t) => t.me?.uid);
  const groups = useStore(live, (s) => s.groups);
  const now = useNow(30_000, groups.length > 0);
  const [told, setTold] = useState<string[]>([]);
  useEffect(() => {
    const due = groups.find((g) => me && g.going.includes(me) && groupNow(g, now) && !told.includes(g.id));
    if (!due) return;
    setTold((t) => [...t, due.id]);
    bus.emit('toast', isCampfire(due) ? `"${due.title}" is starting: the fire is lit on the shore, east of the pier.` : `"${due.title}" is starting: join the others at the library's long table.`);
    if (isCampfire(due)) bus.emit('campfire-due', due.id);
  }, [groups, me, now, told]);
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

// ---------------- group session reminders (this device) ----------------

const REMIND_KEY = 'studyverse-group-reminders';
const reminders = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(REMIND_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};
function toggleReminder(id: string): string[] {
  const now = reminders();
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  localStorage.setItem(REMIND_KEY, JSON.stringify(next));
  return next;
}

/** A toast when a group session I asked to be reminded of starts (checked every 20 s while the game is open). */
export function useGroupReminders() {
  useEffect(() => {
    const check = () => {
      const due = live.getState().groups.filter((g) => reminders().includes(g.id) && g.at <= Date.now());
      for (const g of due) {
        bus.emit('toast', `"${g.title}" is starting now. Join them!`);
        if (isCampfire(g)) bus.emit('campfire-due', g.id);
        toggleReminder(g.id);
      }
    };
    const timer = setInterval(check, 20_000);
    return () => clearInterval(timer);
  }, []);
}

/** On an invitation note: "I'm in" for that session (or how it stands, if it's full, over or cancelled). */
function InvitedButton({ id }: { id: string }) {
  const g = useStore(live, (s) => s.groups.find((x) => x.id === id));
  const me = useStore(town, (t) => t.me?.uid ?? '');
  if (!g || groupOver(g)) return <span className="tag">over</span>;
  const going = g.going.includes(me);
  const full = !going && g.going.length >= (g.seats ?? 6);
  return (
    <button className="ghost small" disabled={full} onClick={() => joinGroup(g.id, !going).catch(() => {})}>
      {going ? "You're in ✓" : full ? 'Full' : "I'm in"}
    </button>
  );
}
