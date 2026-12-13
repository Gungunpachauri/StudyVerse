import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { bus } from '../game/events';
import { town } from '../net/town';
import { campfireState, cancelGroup, firstName, groupEnd, groupNow, isCampfire, joinGroup, live, removeLantern, sendLantern, type GroupSession, type Lantern } from '../net/townLive';
import { say } from '../net/together';
import { peers } from '../net/peers';
import { LANTERN_COLOURS } from '../game/art/corners';
import { CAMPFIRE_DOOR, CAMPFIRE_PX as FIRE } from '../game/world/townMap';
import { GroupPlanForm, InviteSelect, startText } from './groupPlan';
import { Modal } from './Modal';
import { useNow } from './useNow';

const STATE_TEXT = { lit: 'on now', break: 'break round by the fire', embers: 'the fire is burning down', cold: '' };

/** One campfire session: when, who's going, and I'm in / leave / invite / cancel. */
function FireRow({ g, now }: { g: GroupSession; now: number }) {
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const isOwner = useStore(town, (t) => t.info?.owner === t.me?.uid);
  const people = useStore(live, (s) => s.people);
  const going = g.going.includes(me);
  const seats = g.seats ?? 8;
  const { g: on, state } = campfireState([g], now);
  const names = g.going.map((u) => (u === me ? 'you' : firstName(people[u]?.name ?? 'someone'))).join(', ');
  const left = Math.max(1, Math.ceil((groupEnd(g) - now) / 60000));
  return (
    <li className={on ? 'now' : undefined}>
      <p>
        <b>{g.title}</b> · {on ? (state === 'lit' && now >= g.at ? `on now, ${left} min left` : STATE_TEXT[state]) : startText(g.at)} · {g.min} min
      </p>
      <p className="small">
        Hosted by {g.by === me ? 'you' : firstName(g.name)} · {g.min} min of study, then a break round and the lanterns · {g.going.length} of {seats} going: {names}
      </p>
      <small className="muted">
        {g.by !== me && (
          <button className="ghost small" disabled={!going && g.going.length >= seats} onClick={() => joinGroup(g.id, !going).catch(() => {})}>
            {going ? 'Leave' : g.going.length >= seats ? 'Full' : "I'm in"}
          </button>
        )}
        {g.by === me && <InviteSelect g={g} />}
        {(g.by === me || isOwner) && (
          <button className="ghost small" onClick={() => cancelGroup(g.id).catch(() => {})}>
            Cancel
          </button>
        )}
      </small>
    </li>
  );
}

/** The sign by the campfire: what's planned, who's going, and planning one. */
export function CampfireSign({ onClose }: { onClose: () => void }) {
  const groups = useStore(live, (s) => s.groups);
  const blocked = useStore(live, (s) => s.blocked);
  const now = useNow(15_000);
  const fires = groups.filter((g) => isCampfire(g) && groupEnd(g) + 30 * 60000 > now && !blocked.includes(g.by)).sort((a, b) => a.at - b.at);
  const [planning, setPlanning] = useState(false);
  return (
    <Modal title="Campfire Night" onClose={onClose}>
      <p className="lead">Study round the fire on one shared timer, take a break round together, then send a paper lantern out over the water to the Islet. By day, the logs are open to anyone.</p>
      <ul className="notes">
        {fires.map((g) => (
          <FireRow key={g.id} g={g} now={now} />
        ))}
        {!fires.length && <li className="muted">No campfire planned. Plan one and invite people.</li>}
      </ul>
      {planning || !fires.length ? (
        <GroupPlanForm campfireOnly onPlanned={() => setPlanning(false)} />
      ) : (
        <button className="ghost" onClick={() => setPlanning(true)}>
          Plan another campfire
        </button>
      )}
      <LanternList />
      <p className="hint">Places are kept for the people going; anyone else can join while there's room. No attendance: arrive late, leave early, skip the lantern. Your minutes count the same.</p>
      <div className="actions">
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}

/** "Your campfire is starting" with a Walk there button (shown until dismissed or the session ends). */
export function CampfireCall() {
  const groups = useStore(live, (s) => s.groups);
  const [id, setId] = useState<string | null>(null);
  useEffect(() => bus.on('campfire-due', setId), []);
  const g = groups.find((x) => x.id === id);
  useNow(30_000, !!g);
  if (!g || groupEnd(g) < Date.now()) return null;
  return (
    <div className="campfire-call" role="status">
      <span>
        <b>{g.title}</b> is starting by the fire.
      </span>
      <button
        className="primary small"
        onClick={() => {
          bus.emit('walk-to', CAMPFIRE_DOOR);
          setId(null);
        }}
      >
        Walk there
      </button>
      <button className="ghost small" aria-label="Dismiss" onClick={() => setId(null)}>
        ×
      </button>
    </div>
  );
}

// ---------------- the round ----------------

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** How many sit round the fire (me included). */
function useRoundCount(): number {
  const list = useStore(peers, (s) => s.list);
  return 1 + list.filter((p) => p.pose?.sitting && p.pose.scene === 'island' && Math.hypot((p.pose.x - FIRE.x) / 46, (p.pose.y - FIRE.y) / 28) < 1.25).length;
}

/** "Campfire Night · 32:10 left · 6 round the fire", while I'm in the circle. */
export function CampfireBar() {
  const id = useStore(live, (s) => s.campfire);
  const g = useStore(live, (s) => s.groups.find((x) => x.id === id));
  const n = useRoundCount();
  const now = useNow(1000, !!g);
  if (!g) return null;
  const end = groupEnd(g);
  const text = now < g.at ? `starts in ${mmss(g.at - now)}` : now < end ? `${mmss(end - now)} left` : `break round · ${mmss(end + 10 * 60000 - now)}`;
  return (
    <div className="campfire-bar" role="status">
      <b>Campfire Night</b> · <span className="num">{text}</span> · {n} round the fire
    </div>
  );
}

// ---------------- the break round ----------------

const QUESTIONS = [
  "What's one thing you learned this week that surprised you?",
  'What would you study if nothing was ever marked?',
  "What's the best explanation anyone ever gave you?",
  'Which part of tonight went better than you thought?',
  'What will you do first tomorrow?',
  "What's a small thing that helps you focus?",
  'Who taught you something you still use?',
  "What's on your desk right now?",
  "What's one thing you'd tell yourself a year ago?",
  "What's the next thing you're looking forward to?",
];
const hashOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100003, 7);

/** The marshmallow: hold the button to toast it; let go when it's golden. */
function Marshmallow() {
  const [held, setHeld] = useState<number | null>(null);
  const [tone, setTone] = useState(0);
  useEffect(() => {
    if (held === null) return;
    const t = setInterval(() => setTone(Math.min(4, Math.floor((Date.now() - held) / 900))), 100);
    return () => clearInterval(t);
  }, [held]);
  const colours = ['#fbf7ee', '#f6e3b8', '#e8b46a', '#c47a3a', '#5a3a32'];
  const done = () => {
    if (held === null) return;
    setHeld(null);
    const lines = ['Still a bit pale. Hold it over the fire a little longer.', 'Barely warm. Try again!', 'Golden brown. Perfect.', 'Toasty and gooey. Lovely.', 'A little charred. Still tasty.'];
    bus.emit('toast', lines[tone]);
    setTimeout(() => setTone(0), 1500);
  };
  return (
    <button
      className={`ghost marshmallow${held !== null ? ' held' : ''}`}
      onPointerDown={() => {
        setTone(0);
        setHeld(Date.now());
      }}
      onPointerUp={done}
      onPointerLeave={done}
      onKeyDown={(e) => e.key === ' ' && held === null && setHeld(Date.now())}
      onKeyUp={(e) => e.key === ' ' && done()}
    >
      <svg viewBox="0 0 14 14" width="18" height="18" aria-hidden>
        <rect x="1" y="9" width="7" height="1" fill="#754c60" />
        <rect x="7" y="5" width="6" height="6" rx="1" fill={colours[tone]} stroke="#2e2440" />
      </svg>
      {held !== null ? 'Toasting… let go when golden' : 'Toast a marshmallow (hold)'}
    </button>
  );
}

/** The break round's card: tonight's question, a marshmallow, and the lantern to send. */
export function FireBreak({ onClose }: { onClose: () => void }) {
  const { g, state } = campfireState(useStore(live, (s) => s.groups), useNow(1000));
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const mine = useStore(live, (s) => s.lanterns.find((l) => l.uid === me));
  const [offset, setOffset] = useState(0);
  const [answer, setAnswer] = useState('');
  const [line, setLine] = useState('');
  const [colour, setColour] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!g) return null;
  const question = QUESTIONS[(hashOf(g.id) + offset) % QUESTIONS.length];
  const left = groupEnd(g) + 10 * 60000 - Date.now();
  return (
    <Modal title={state === 'break' ? `Break round · ${mmss(left)}` : 'After the fire'} onClose={onClose}>
      <p className="field-label">Tonight's question</p>
      <p className="lead">{question}</p>
      <form
        className="note-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!answer.trim()) return;
          say(answer);
          setAnswer('');
        }}
      >
        <input value={answer} maxLength={80} onChange={(e) => setAnswer(e.target.value)} placeholder="Your answer (optional)" aria-label="Your answer" />
        <button disabled={!answer.trim()}>Say it</button>
      </form>
      <p className="hint">Answers show as bubbles over the fire. Nobody has to answer.</p>
      <div className="actions left">
        <button className="ghost" onClick={() => setOffset((o) => o + 1)}>
          Another question
        </button>
        <Marshmallow />
      </div>

      <p className="field-label">Send a lantern</p>
      {mine ? (
        <p className="small">
          Your <span style={{ color: LANTERN_COLOURS[mine.color] }}>■</span> lantern is out on the water: “{mine.text}”. It stays lit all night.
        </p>
      ) : (
        <form
          className="lantern-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!line.trim() || busy) return;
            setBusy(true);
            const ok = await sendLantern(line, colour, g.id).catch(() => false);
            setBusy(false);
            if (ok) {
              keepNight(g, { uid: me, name: 'You', text: line.trim(), color: colour, group: g.id, at: Date.now() });
              bus.emit('toast', 'You let your lantern go. It drifts out towards the Islet.');
              onClose();
            } else bus.emit('toast', 'The lantern did not go. Try again in a moment.');
          }}
        >
          <input value={line} maxLength={60} onChange={(e) => setLine(e.target.value)} placeholder="What did you do tonight?" aria-label="What did you do tonight?" />
          <div className="lantern-colours" role="radiogroup" aria-label="Colour">
            {LANTERN_COLOURS.map((c, i) => (
              <button type="button" key={c} role="radio" aria-checked={colour === i} aria-label={`Colour ${i + 1}`} style={{ background: c }} onClick={() => setColour(i)} />
            ))}
          </div>
          <div className="actions">
            <button type="button" className="ghost" onClick={onClose}>
              Skip
            </button>
            <button className="primary" disabled={!line.trim() || busy}>
              Let it go
            </button>
          </div>
        </form>
      )}
      <p className="hint">Your lantern is kept in your journal as a page of the night: who was there, and what everyone wrote.</p>
    </Modal>
  );
}

// ---------------- pages of the night (this device) ----------------

export interface NightPage {
  id: string;
  title: string;
  at: number;
  names: string[];
  lines: { name: string; text: string; color: number }[];
}
const NIGHTS_KEY = 'studyverse-nights';
export function nightPages(): NightPage[] {
  try {
    return (JSON.parse(localStorage.getItem(NIGHTS_KEY) ?? '[]') as NightPage[]).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}
function saveNights(p: NightPage[]) {
  localStorage.setItem(NIGHTS_KEY, JSON.stringify(p.slice(0, 60)));
}
/** Start (or update) the page for a night I sent a lantern from. */
function keepNight(g: GroupSession, mine: Lantern) {
  const people = live.getState().people;
  const pages = nightPages().filter((p) => p.id !== g.id);
  const names = g.going.filter((u) => u !== mine.uid).map((u) => firstName(people[u]?.name ?? 'a neighbour'));
  const lines = [{ name: 'You', text: mine.text, color: mine.color }, ...live.getState().lanterns.filter((l) => l.group === g.id && l.uid !== mine.uid).map((l) => ({ name: firstName(l.name), text: l.text, color: l.color }))];
  saveNights([{ id: g.id, title: g.title, at: g.at, names, lines }, ...pages]);
}
/** Keeps my pages up to date as the others' lanterns arrive later in the night. */
export function NightKeeper() {
  const lanterns = useStore(live, (s) => s.lanterns);
  const me = useStore(town, (t) => t.me?.uid ?? '');
  useEffect(() => {
    const pages = nightPages();
    let changed = false;
    for (const p of pages) {
      for (const l of lanterns.filter((x) => x.group === p.id && x.uid !== me)) {
        const name = firstName(l.name);
        if (!p.lines.some((x) => x.name === name && x.text === l.text)) {
          p.lines.push({ name, text: l.text, color: l.color });
          changed = true;
        }
      }
    }
    if (changed) saveNights(pages);
  }, [lanterns, me]);
  return null;
}

/** The owner's lantern tools on the sign: take a line down. */
export function LanternList() {
  const lanterns = useStore(live, (s) => s.lanterns);
  const blocked = useStore(live, (s) => s.blocked);
  const isOwner = useStore(town, (t) => t.info?.owner === t.me?.uid);
  const list = lanterns.filter((l) => !blocked.includes(l.uid));
  if (!list.length) return null;
  return (
    <>
      <p className="field-label">Lanterns on the water tonight</p>
      <ul className="notes lanterns">
        {list.map((l) => (
          <li key={l.uid}>
            <span style={{ color: LANTERN_COLOURS[l.color] }}>■</span> “{l.text}” <small className="muted">· {firstName(l.name)}</small>
            {isOwner && (
              <button className="ghost small" onClick={() => removeLantern(l.uid).catch(() => {})}>
                Take down
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Everyone in town hears when a fire is lit (the people going get the Walk there call instead). */
export function FireLitNotes() {
  const groups = useStore(live, (s) => s.groups);
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const now = useNow(30_000, groups.length > 0);
  const [told, setTold] = useState<string[]>([]);
  useEffect(() => {
    const lit = groups.find((g) => isCampfire(g) && groupNow(g, now) && !g.going.includes(me) && !told.includes(g.id));
    if (!lit) return;
    setTold((t) => [...t, lit.id]);
    bus.emit('toast', `A spark goes up over the shore: Campfire Night, "${lit.title}", is lit. Anyone can join while there's room.`);
  }, [groups, me, now, told]);
  return null;
}
