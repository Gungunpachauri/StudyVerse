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
import { addFriend, block, friends, mute } from '../net/friends';
import { giveStamp } from '../net/community';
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
      <h3>This week in town</h3>
      <p className="small">
        <b>{hm(g.done)}</b> of {hm(g.target)} studied together.{' '}
        {g.done >= g.target ? 'You did it: the fountain in the square is flowing!' : `At ${hm(g.target)} the fountain in the square starts flowing.`}
      </p>
      <span className="bar" aria-label={`Town goal ${Math.round(pct)}% done`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <p className="small jar-line">Town jar: {jarTotal(jar)} coins shared this week. Starts again every Monday.</p>
    </div>
  );
}

/**
 * The town's boards, each with its own look and nothing to scroll:
 * - crier: the Town Crier in the square, a cork board of pinned cards (the week, who studied today, group sessions
 *   (planned here), and the newest notes as sticky notes);
 * - rally: the Rally Board in the study hub, what's happening right now (sessions on now, who is in town, what's next);
 * - pinwall: the Pin Wall in the study hub, just the sticky notes.
 */
export type BoardKind = 'crier' | 'rally' | 'pinwall';
const STICKY = ['#d8f0c8', '#f6d9c8', '#f7ebaa', '#d6e6f5', '#efd3ea'];

export function NoticePanel({ kind = 'crier', onClose }: { kind?: BoardKind; onClose: () => void }) {
  const t = useStore(town);
  const [pinning, setPinning] = useState(false);
  const [planning, setPlanning] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const title = kind === 'rally' ? 'Rally Board' : kind === 'pinwall' ? 'Pin Wall' : `${t.info?.name ?? 'Town'} · Town Crier`;

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`board board-${kind}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="board-title">{title}</h2>
        {!t.townId ? (
          <p className="board-empty">Join a town from the Town menu to see its boards.</p>
        ) : kind === 'crier' ? (
          <div className="board-grid">
            <WeekCard />
            <div className="pinned sessions-card">{planning ? <PlanCard onDone={() => setPlanning(false)} /> : <SessionsCard onPlan={() => setPlanning(true)} />}</div>
            <StudiedCard />
            <Stickies max={3} />
          </div>
        ) : kind === 'rally' ? (
          <RallyBoard />
        ) : (
          <div className="pin-wall">
            <Stickies max={8} />
          </div>
        )}
        <div className="board-foot">
          {t.townId && kind !== 'rally' && (
            pinning ? (
              <PinForm onDone={() => setPinning(false)} />
            ) : (
              <button className="primary" onClick={() => setPinning(true)}>
                Pin a note
              </button>
            )
          )}
          {kind === 'rally' && <p className="board-hint">Plan a group session at the Town Crier in the square.</p>}
          {t.townId && kind === 'crier' && <button onClick={() => (onClose(), bus.emit('open-community'))}>Clubs and events</button>}
          <button onClick={onClose}>
            Close <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

function WeekCard() {
  const s = useStore(live);
  const t = useStore(town);
  const g = townGoal(s, t);
  const pct = Math.min(100, (g.done / g.target) * 100);
  return (
    <div className="pinned week-card">
      <h3>This week together</h3>
      <p className="big-num">
        {hm(g.done)} <span>of {hm(g.target)}</span>
      </p>
      <span className="bar" aria-label={`Town goal ${Math.round(pct)}% done`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <p className="small">
        {g.done >= g.target ? 'The fountain is flowing for the rest of the week!' : `At ${hm(g.target)} the fountain flows for the rest of the week.`} Every minute counts the same; nobody is
        ranked. Town jar: {jarTotal(s.jar)} coins.
      </p>
    </div>
  );
}

function StudiedCard() {
  const s = useStore(live);
  const t = useStore(town);
  const studied = t.members.filter((m) => studiedToday(m.uid));
  return (
    <div className="pinned studied-card">
      <h3>Studied today</h3>
      {studied.length ? (
        <ul className="faces">
          {studied.slice(0, 10).map((m) => {
            const p = s.people[m.uid];
            return (
              <li key={m.uid} title={m.uid === t.me?.uid ? 'you' : firstName(m.name)}>
                {p?.look ? <Face look={p.look} size={36} /> : <span className="face-blank">{firstName(m.name)[0]}</span>}
                <small>{m.uid === t.me?.uid ? 'you' : firstName(m.name)}</small>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="small muted">Nobody yet today. Be the first!</p>
      )}
    </div>
  );
}

/** Group sessions, newest few, with join and remind; `onPlan` shows the plan button (the Town Crier only). */
function SessionsCard({ onPlan, onlyNow = false }: { onPlan?: () => void; onlyNow?: boolean }) {
  const s = useStore(live);
  const me = useStore(town, (t) => t.me?.uid);
  const isOwner = useStore(town, (t) => t.info?.owner === t.me?.uid);
  useNow(30_000);
  const [reminding, setReminding] = useState(reminders);
  const groups = s.groups.filter((g) => !groupOver(g) && !s.blocked.includes(g.by) && (!onlyNow || groupNow(g)));
  return (
    <>
      <h3>{onlyNow ? 'On now' : 'Group sessions'}</h3>
      {groups.length ? (
        <ul className="session-list">
          {groups.slice(0, 3).map((g) => {
            const going = g.going.includes(me ?? '');
            const cap = g.seats ?? 6;
            return (
              <li key={g.id} className={groupNow(g) ? 'now' : undefined}>
                <span className="hourglass" aria-hidden="true">⌛</span>
                <span className="session-text">
                  <b>
                    {groupNow(g) ? 'On now' : startText(g.at)} · {isCampfire(g) ? 'Campfire' : 'Library long table'}
                  </b>
                  <small>
                    {g.title} · {g.min} min · {g.going.length}/{cap} going
                  </small>
                </span>
                <span className="session-btns">
                  {g.by !== me && (
                    <button className={going ? 'small' : 'primary small'} disabled={!going && g.going.length >= cap} onClick={() => joinGroup(g.id, !going).catch(() => {})}>
                      {going ? 'Leave' : 'Join'}
                    </button>
                  )}
                  {!groupNow(g) && g.by !== me && (
                    <button className="small" aria-pressed={reminding.includes(g.id)} onClick={() => setReminding(toggleReminder(g.id))}>
                      {reminding.includes(g.id) ? 'Reminding ✓' : 'Remind me'}
                    </button>
                  )}
                  {g.by === me && isCampfire(g) && <InviteSelect g={g} />}
                  {(g.by === me || isOwner) && (
                    <button className="ghost small" onClick={() => cancelGroup(g.id).catch(() => {})}>
                      Cancel
                    </button>
                  )}
                </span>
              </li>
            );
          })}
          {groups.length > 3 && <li className="muted small">and {groups.length - 3} more later</li>}
        </ul>
      ) : (
        <p className="small muted">{onlyNow ? 'No group session right now.' : 'Nothing planned yet.'}</p>
      )}
      {onPlan && (
        <button className="small plan-btn" onClick={onPlan}>
          + Plan a session
        </button>
      )}
    </>
  );
}

function PlanCard({ onDone }: { onDone: () => void }) {
  return (
    <>
      <h3>Plan a group session</h3>
      <p className="small muted">One timer for everyone: the library's long table (up to six) or the campfire on the shore (up to eight).</p>
      <GroupPlanForm onPlanned={onDone} />
      <button className="ghost small" onClick={onDone}>
        Back
      </button>
    </>
  );
}

/** The newest notes as sticky notes. */
function Stickies({ max }: { max: number }) {
  const s = useStore(live);
  const t = useStore(town);
  const me = t.me?.uid;
  const isOwner = t.info?.owner === me;
  const notices = s.notices.filter((n) => !s.blocked.includes(n.uid));
  if (!notices.length) return <p className="sticky empty">No notes yet. Pin the first one!</p>;
  return (
    <>
      {notices.slice(0, max).map((n, i) => (
        <div key={n.id} className="sticky" style={{ background: STICKY[i % STICKY.length], transform: `rotate(${((i * 7) % 5) - 2}deg)` }}>
          <p>
            <b>{n.uid === me ? 'You' : firstName(n.name)}:</b> {n.text}
          </p>
          <small>
            {when(n.at)}
            {(n.uid === me || isOwner) && (
              <button className="ghost small" onClick={() => deleteNotice(n.id).catch(() => {})}>
                Take down
              </button>
            )}
          </small>
        </div>
      ))}
    </>
  );
}

function PinForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="pin-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim() || busy) return;
        setBusy(true);
        try {
          if (await postNotice(text)) onDone();
        } catch {
          bus.emit('toast', 'The note did not stick. Try again in a moment.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <input autoFocus value={text} maxLength={NOTE_MAX} onChange={(e) => setText(e.target.value)} placeholder="A study plan, a hello, a lost scarf..." aria-label="New note" />
      <button className="primary" disabled={busy || !text.trim()}>
        Pin it
      </button>
      <button type="button" className="ghost" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

/** The Rally Board: what is happening right now, and what is next today. */
function RallyBoard() {
  const s = useStore(live);
  const t = useStore(town);
  useNow(30_000);
  const online = t.members.filter((m) => m.uid !== t.me?.uid && s.people[m.uid]?.online);
  const today = new Date().toDateString();
  const next = s.groups.filter((g) => !groupOver(g) && !groupNow(g) && new Date(g.at).toDateString() === today).slice(0, 3);
  return (
    <div className="rally-grid">
      <div className="rally-col">
        <SessionsCard onlyNow />
      </div>
      <div className="rally-col">
        <h3>In town now</h3>
        {online.length ? (
          <ul className="rally-people">
            {online.slice(0, 8).map((m) => {
              const p = s.people[m.uid];
              return (
                <li key={m.uid}>
                  {p?.look ? <Face look={p.look} size={28} /> : <span className="face-blank">{firstName(m.name)[0]}</span>}
                  <b>{firstName(m.name)}</b> <small>{placeText(p?.place ?? null) || 'out in town'}</small>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="small">Nobody else is online right now.</p>
        )}
      </div>
      <div className="rally-col">
        <h3>Later today</h3>
        {next.length ? (
          <ul className="rally-next">
            {next.map((g) => (
              <li key={g.id}>
                <b>{startText(g.at).replace('today ', '')}</b> {g.title} <small>({g.going.length} going)</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small">Nothing else planned today.</p>
        )}
      </div>
    </div>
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
  const f = useStore(friends);
  const me = t.me?.uid;
  const others = t.members.filter((m) => m.uid !== me);
  // Signed in: mute and block go to my account (every device); otherwise this device only.
  const doMute = (uid: string, on: boolean) => (f.me ? void mute(uid, on) : setMuted(uid, on));
  const doBlock = (uid: string, on: boolean) => (f.me ? void block(uid, on) : setBlocked(uid, on));
  if (!others.length) return null;
  return (
    <>
      <h3>People in town</h3>
      <ul className="town-list people">
        {others.map((m) => {
          const p = s.people[m.uid];
          const muted = s.muted.includes(m.uid);
          const blocked = s.blocked.includes(m.uid);
          return (
            <li key={m.uid}>
              <span className={`dot${p?.online ? ' on' : ''}`} aria-hidden="true" />
              <b>{m.name}</b>
              {t.info?.owner === m.uid && <span className="tag">owner</span>}{' '}
              <span className="muted">{p?.online ? `online · ${placeText(p.place)}` : 'offline'}</span>
              {studiedToday(m.uid) && <span className="tag">studied today</span>}
              <span className="people-tools">
                {f.me && !blocked && !f.friends.some((x) => x.uid === m.uid) && (
                  <button className="small" disabled={f.sent.includes(m.uid)} onClick={() => void addFriend(m.uid).then((ok) => bus.emit('toast', ok ? 'Friend request sent.' : 'Could not send that request.'))}>
                    {f.sent.includes(m.uid) ? 'Asked' : f.requests.some((r) => r.uid === m.uid) ? 'Accept friend' : 'Add friend'}
                  </button>
                )}
                {f.friends.some((x) => x.uid === m.uid) && <span className="tag">friend</span>}
                {f.me && !blocked && studiedToday(m.uid) && studiedToday(f.me) && (
                  <button className="ghost small" onClick={() => void giveStamp(m.uid).then((ok) => bus.emit('toast', ok ? `You gave ${m.name.split(' ')[0]} a study stamp.` : 'You already gave them a stamp today.'))}>
                    Give stamp
                  </button>
                )}
                <button className="ghost small" aria-pressed={muted} onClick={() => doMute(m.uid, !muted)}>
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <button className="ghost small" aria-pressed={blocked} onClick={() => doBlock(m.uid, !blocked)}>
                  {blocked ? 'Unblock' : 'Block'}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint">Mute: you stop seeing their chat. Block: you stop seeing them, their notes and their knocks. Only you are affected, and they aren't told.</p>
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
