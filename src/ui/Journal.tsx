import { useMemo, useState } from 'react';
import { bus } from '../game/events';
import { dayKey, formatMinutes, weekStart } from '../logic/time';
import { levelFromXp, levelProgress } from '../logic/rewards';
import { game, MODES, SUBJECT_COLORS, subjectById, useGame } from '../store/store';
import type { Subject } from '../store/types';
import { Modal } from './Modal';
import { townsEnabled } from '../net/town';
import { nightPages } from './Campfire';
import { LANTERN_COLOURS } from '../game/art/corners';

type Tab = 'overview' | 'subjects' | 'history' | 'flowers' | 'nights' | 'settings';
const TAB_NAMES: Record<Tab, string> = { overview: 'Overview', subjects: 'Subjects', history: 'History', flowers: 'Pressed flowers', nights: 'Lanterns', settings: 'Settings' };

export function Journal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <Modal title="Study journal" onClose={onClose} wide notebook>
      <div className="tabs" role="tablist">
        {(['overview', 'subjects', 'history', 'flowers', ...(townsEnabled ? ['nights'] : []), 'settings'] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
            {TAB_NAMES[t]}
          </button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'subjects' && <Subjects />}
      {tab === 'history' && <History />}
      {tab === 'flowers' && <PressedFlowers />}
      {tab === 'nights' && <Nights />}
      {tab === 'settings' && <Settings />}
    </Modal>
  );
}

function Overview() {
  const sessions = useGame((s) => s.sessions);
  const subjects = useGame((s) => s.subjects);
  const goal = useGame((s) => s.settings.dailyGoalMin);
  const xp = useGame((s) => s.xp);
  const coins = useGame((s) => s.coins);
  const seeds = useGame((s) => s.seeds);

  const stats = useMemo(() => {
    const now = Date.now();
    const today = dayKey(now);
    const wk = weekStart(now);
    const week = sessions.filter((s) => s.endedAt >= wk);
    const days = Array.from({ length: 7 }, (_, i) => {
      const key = dayKey(wk + i * 86400000 + 3600000 * 12);
      return { key, min: sessions.filter((s) => dayKey(s.endedAt) === key).reduce((a, s) => a + s.minutes, 0) };
    });
    const bySubject = new Map<string | null, number>();
    for (const s of week) bySubject.set(s.subjectId, (bySubject.get(s.subjectId) ?? 0) + s.minutes);
    return {
      today: sessions.filter((s) => dayKey(s.endedAt) === today).reduce((a, s) => a + s.minutes, 0),
      week: week.reduce((a, s) => a + s.minutes, 0),
      total: sessions.reduce((a, s) => a + s.minutes, 0),
      days,
      todayKey: today,
      bySubject: [...bySubject.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [sessions]);

  const maxSubj = Math.max(1, ...stats.bySubject.map(([, m]) => m));
  const maxDay = Math.max(goal, ...stats.days.map((d) => d.min));
  const lv = levelFromXp(xp);

  return (
    <div className="journal">
      <div className="stat-row">
        <div className="stat">
          <span className="stat-num">{formatMinutes(stats.today)}</span>
          <span className="stat-label">today of {formatMinutes(goal)} goal</span>
        </div>
        <div className="stat">
          <span className="stat-num">{formatMinutes(stats.week)}</span>
          <span className="stat-label">this week</span>
        </div>
        <div className="stat">
          <span className="stat-num">{formatMinutes(stats.total)}</span>
          <span className="stat-label">all time</span>
        </div>
      </div>

      <h3>This week</h3>
      <div className="week" aria-label="Focus minutes per day this week">
        {stats.days.map((d, i) => (
          <div key={d.key} className={`day${d.key === stats.todayKey ? ' today' : ''}`}>
            <div className="day-bar">
              <i style={{ height: `${(d.min / maxDay) * 100}%` }} className={d.min >= goal ? 'met' : ''} />
            </div>
            <span>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</span>
            <small>{d.min ? `${d.min}m` : ''}</small>
          </div>
        ))}
      </div>
      <p className="muted small">Days you met your goal are green. Missed days are simply empty: nothing is lost.</p>

      <h3>By subject this week</h3>
      {stats.bySubject.length === 0 && <p className="muted">No sessions this week yet. The desk in the library is waiting.</p>}
      {stats.bySubject.map(([id, min]) => {
        const s = subjectById(subjects, id);
        return (
          <div className="hbar" key={id ?? 'none'}>
            <span className="hbar-label">{s?.name ?? 'No subject'}</span>
            <span className="bar">
              <i style={{ width: `${(min / maxSubj) * 100}%`, background: s?.color ?? '#c9a27a' }} />
            </span>
            <span className="hbar-val">{formatMinutes(min)}</span>
          </div>
        );
      })}

      <h3>You and Pip</h3>
      <div className="hbar">
        <span className="hbar-label">Level {lv}</span>
        <span className="bar">
          <i style={{ width: `${levelProgress(xp) * 100}%` }} />
        </span>
        <span className="hbar-val">{xp} XP</span>
      </div>
      <p className="muted small">
        {coins} coins · {seeds.common} seeds · {seeds.rare} rare seeds
      </p>
    </div>
  );
}

function Subjects() {
  const subjects = useGame((s) => s.subjects);
  const sessions = useGame((s) => s.sessions);
  const [name, setName] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of sessions) if (s.subjectId) m.set(s.subjectId, (m.get(s.subjectId) ?? 0) + s.minutes);
    return m;
  }, [sessions]);

  const visible = subjects.filter((s) => showArchived || !s.archived);
  return (
    <div className="journal">
      <form
        className="row-inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (game().addSubject(name)) setName('');
        }}
      >
        <input aria-label="New subject name" maxLength={40} placeholder="New subject, for example Japanese or Guitar" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={!name.trim()}>
          Add subject
        </button>
      </form>
      {subjects.length === 0 && <p className="muted">Create subjects for anything you work on. Topics inside a subject are optional and can be ticked off as milestones.</p>}
      {visible.map((s) => (
        <SubjectRow key={s.id} subject={s} minutes={totals.get(s.id) ?? 0} />
      ))}
      {subjects.some((s) => s.archived) && (
        <button className="ghost small-btn" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived subjects' : 'Show archived subjects'}
        </button>
      )}
    </div>
  );
}

function SubjectRow({ subject, minutes }: { subject: Subject; minutes: number }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(subject.name);
  const [topic, setTopic] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = subject.topics.filter((t) => t.done).length;

  return (
    <div className={`subject${subject.archived ? ' archived' : ''}`}>
      <div className="subject-head">
        <button
          className="swatch-btn"
          style={{ background: subject.color }}
          aria-label="Change colour"
          title="Change colour"
          onClick={() => game().setSubjectColor(subject.id, SUBJECT_COLORS[(SUBJECT_COLORS.indexOf(subject.color) + 1) % SUBJECT_COLORS.length])}
        />
        {editing ? (
          <form
            className="row-inline grow"
            onSubmit={(e) => {
              e.preventDefault();
              game().renameSubject(subject.id, name);
              setEditing(false);
            }}
          >
            <input aria-label="Subject name" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit">Save</button>
          </form>
        ) : (
          <button className="subject-name" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {subject.name}
            <small>
              {formatMinutes(minutes)}
              {subject.topics.length ? `, ${done} of ${subject.topics.length} topics done` : ''}
            </small>
          </button>
        )}
      </div>
      {open && (
        <div className="subject-body">
          {subject.topics.map((t) => (
            <div className="topic" key={t.id}>
              <label>
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={(e) => {
                    if (game().setTopicDone(subject.id, t.id, e.target.checked)) bus.emit('toast', 'Milestone reached! You got a rare golden seed. Plant it in the garden.');
                  }}
                />
                <span className={t.done ? 'done' : ''}>{t.name}</span>
              </label>
              <button className="icon" aria-label={`Delete topic ${t.name}`} onClick={() => game().deleteTopic(subject.id, t.id)}>
                ×
              </button>
            </div>
          ))}
          <form
            className="row-inline"
            onSubmit={(e) => {
              e.preventDefault();
              game().addTopic(subject.id, topic);
              setTopic('');
            }}
          >
            <input aria-label="New topic" maxLength={60} placeholder="Add a topic or milestone (optional)" value={topic} onChange={(e) => setTopic(e.target.value)} />
            <button type="submit" disabled={!topic.trim()}>
              Add
            </button>
          </form>
          <div className="actions small-actions">
            <button className="ghost" onClick={() => setEditing(true)}>
              Rename
            </button>
            <button className="ghost" onClick={() => game().setArchived(subject.id, !subject.archived)}>
              {subject.archived ? 'Unarchive' : 'Archive'}
            </button>
            {!confirmDelete ? (
              <button className="ghost danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            ) : (
              <>
                <span className="muted small">Delete for good? Its minutes stay in your history.</span>
                <button className="danger" onClick={() => game().deleteSubject(subject.id)}>
                  Delete
                </button>
                <button className="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function History() {
  const sessions = useGame((s) => s.sessions);
  const subjects = useGame((s) => s.subjects);
  if (!sessions.length) return <p className="muted">Your finished sessions will appear here.</p>;
  return (
    <ul className="history">
      {sessions.slice(0, 60).map((s) => {
        const subj = subjectById(subjects, s.subjectId);
        const topic = subj?.topics.find((t) => t.id === s.topicId);
        const mode = MODES.find((m) => m.id === s.mode);
        const d = new Date(s.endedAt);
        return (
          <li key={s.id}>
            <span className="dot" style={{ background: subj?.color ?? '#c9a27a' }} />
            <div className="history-main">
              <b>{[subj?.name ?? 'Focus', topic?.name].filter(Boolean).join(': ')}</b>
              <span className="muted small">
                {d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, {d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                {mode ? `, ${mode.label}` : ''}
                {s.completed ? '' : ', ended early'}
              </span>
              {s.place === 'campfire' && <span className="small campfire-line">Campfire{s.with?.length ? ` with ${listNames(s.with)}` : ''}</span>}
              {s.note && <span className="note">“{s.note}”</span>}
            </div>
            <span className="history-min">{s.minutes} min</span>
          </li>
        );
      })}
    </ul>
  );
}

/** A pressed lily (the garden pond's), drawn in pixels. */
function Lily() {
  return (
    <svg className="pressed-lily" viewBox="0 0 14 10" width="28" height="20" aria-hidden="true" shapeRendering="crispEdges">
      <rect x="1" y="4" width="12" height="6" fill="#67835c" />
      <rect x="2" y="5" width="10" height="4" fill="#8db15d" />
      <rect x="3" y="2" width="8" height="4" fill="#754c60" />
      <rect x="5" y="0" width="4" height="3" fill="#754c60" />
      <rect x="4" y="3" width="6" height="2" fill="#f0c2c8" />
      <rect x="6" y="1" width="2" height="2" fill="#f0c2c8" />
      <rect x="6" y="3" width="2" height="1" fill="#eae178" />
    </svg>
  );
}

/** Pressed flowers (board 10): one lily for each finished session in the Study Garden, kept for good. */
function PressedFlowers() {
  const sessions = useGame((s) => s.sessions);
  const subjects = useGame((s) => s.subjects);
  const lilies = sessions.filter((s) => s.place === 'garden' && s.completed && s.minutes > 0);
  if (!lilies.length)
    return <p className="muted">Finish a session in the Study Garden and a lily opens on its pond. At the end of the day it is pressed here and kept for good.</p>;
  const days = new Map<string, typeof lilies>();
  for (const l of lilies) days.set(dayKey(l.endedAt), [...(days.get(dayKey(l.endedAt)) ?? []), l]);
  return (
    <div className="pressed">
      <p className="muted small">
        {lilies.length} lil{lilies.length === 1 ? 'y' : 'ies'} pressed, {formatMinutes(lilies.reduce((t, l) => t + l.minutes, 0))} in the garden.
      </p>
      {[...days.entries()].map(([day, list]) => (
        <div key={day} className="pressed-day">
          <b>{new Date(list[0].endedAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
          <ul>
            {list.map((l) => (
              <li key={l.id}>
                <Lily />
                <span>{subjectById(subjects, l.subjectId)?.name ?? 'Focus'}</span>
                <small>{l.minutes} min</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Settings() {
  const goal = useGame((s) => s.settings.dailyGoalMin);
  const soundOn = useGame((s) => s.settings.sound);
  const [goalText, setGoalText] = useState(String(goal));
  const [resetStep, setResetStep] = useState(0);

  return (
    <div className="journal">
      <label className="field-label" htmlFor="goal">
        Daily focus goal (minutes)
      </label>
      <div className="row-inline">
        <input id="goal" inputMode="numeric" value={goalText} onChange={(e) => setGoalText(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        <button disabled={!goalText || Number(goalText) === goal} onClick={() => game().setDailyGoal(Number(goalText))}>
          Save goal
        </button>
      </div>
      <p className="muted small">A gentle target. Missing it never costs you anything.</p>

      <label className="check">
        <input type="checkbox" checked={soundOn} onChange={(e) => game().setSound(e.target.checked)} /> Sound effects
      </label>

      <h3>Your data</h3>
      <p className="muted small">Your progress is saved in this browser on this device. Accounts and sync across devices come in a later update.</p>
      {resetStep === 0 && (
        <button className="ghost danger" onClick={() => setResetStep(1)}>
          Start over…
        </button>
      )}
      {resetStep === 1 && (
        <div className="confirm">
          <p>This deletes your subjects, history, coins and island progress on this device. It cannot be undone.</p>
          <div className="actions">
            <button
              className="danger"
              onClick={() => {
                game().resetAll();
                setResetStep(0);
              }}
            >
              Delete everything
            </button>
            <button className="ghost" onClick={() => setResetStep(0)}>
              Keep my progress
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Theo", "Theo and Ines", "Theo, Ines and Sam". */
function listNames(n: string[]) {
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** Pages of Campfire Nights: who was there and what everyone's lantern said. */
function Nights() {
  const pages = nightPages();
  if (!pages.length) return <p className="muted">Send a lantern at the end of a Campfire Night and the night is kept here.</p>;
  return (
    <ul className="nights">
      {pages.map((p) => (
        <li key={p.id} className="night-page">
          <b>{p.title}</b>
          <span className="muted small">
            {new Date(p.at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
            {p.names.length ? ` · with ${listNames(p.names)}` : ''}
          </span>
          <ul>
            {p.lines.map((l, i) => (
              <li key={i}>
                <span style={{ color: LANTERN_COLOURS[l.color] }}>■</span> “{l.text}” <small className="muted">· {l.name}</small>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
