import { useEffect, useState } from 'react';
import { menuItem } from '../logic/cafe';
import { TIME_SCALE } from '../config';
import { activeMinutes, formatClock } from '../logic/time';
import { REWARD } from '../logic/rewards';
import { game, MODES, subjectById, useGame } from '../store/store';
import { useNow } from './useNow';
import { sound } from './sound';
import { useStore } from 'zustand';
import { peers } from '../net/peers';
import { say } from '../net/together';
import { Face } from './Face';
import { Emote, statusOf } from './Hud';
import { matesOf } from './mates';

/** Reactions while focusing: one key each, a little emote over your head. Chat waits for the break. */
const REACTIONS = [11, 13, 4, 12];

/** The timer shown on top of the world while a session runs. */
export function FocusCard() {
  const active = useGame((s) => s.active);
  const treat = useGame((s) => s.treat);
  const subjects = useGame((s) => s.subjects);
  const now = useNow(250, !!active);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const done = active ? activeMinutes(active, now, TIME_SCALE) : 0;
  const remainingSec = active ? Math.max(0, (active.plannedMin - done) * 60) : 0;

  useEffect(() => {
    if (active && active.pausedAt === null && remainingSec <= 0) {
      const outcome = game().finishSession(true);
      if (outcome) sound.complete();
    }
  }, [active, remainingSec]);

  useEffect(() => {
    if (!active) setConfirmEnd(false);
  }, [active]);

  const list = useStore(peers, (s) => s.list);
  const mates = active ? matesOf(list) : [];
  const together = mates.some((p) => statusOf(p, now) === 'focus');
  useEffect(() => {
    if (together && active && active.pausedAt === null) game().markTogether();
  }, [together, active]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= REACTIONS.length) say(`:e${REACTIONS[n - 1]}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (!active) return null;
  const subject = subjectById(subjects, active.subjectId);
  const topic = subject?.topics.find((t) => t.id === active.topicId);
  const mode = MODES.find((m) => m.id === active.mode);
  const label = [subject?.name ?? 'Focus', topic?.name, mode?.label].filter(Boolean).join(' · ');
  const paused = active.pausedAt !== null;
  const kept = Math.floor(done);
  const focusing = mates.filter((p) => statusOf(p, now) === 'focus').length;

  return (
    <>
      <div className="focus-card lantern" role="timer" aria-live="off">
        <p className="focus-label">
          <span className="subj" style={{ background: subject?.color ?? 'var(--gold)' }} />
          {label}
          {focusing > 0 && <span className="focus-with"> · with {focusing}</span>}
        </p>
        <div className="focus-time num">{formatClock(remainingSec)}</div>
        <span className="bar lantern-bar">
          <i style={{ width: `${Math.min(100, (done / active.plannedMin) * 100)}%` }} />
        </span>
        <p className="focus-power">
          {paused ? 'Paused. Paused time does not count.' : active.power === 'explore' ? 'Pip is scouting the mist…' : 'Your garden is growing…'}
          {active.together && ' · together bonus +25%'}
          {treat && ` · ${menuItem(treat)?.name.toLowerCase()} on your desk`}
        </p>
        {!confirmEnd ? (
          <div className="actions center">
            {paused ? (
              <button className="primary" onClick={() => game().resume()}>
                Resume
              </button>
            ) : (
              <button onClick={() => game().pause()}>Pause</button>
            )}
            <button className="danger" onClick={() => setConfirmEnd(true)}>
              End
            </button>
          </div>
        ) : (
          <div className="confirm">
            <p>
              {kept >= REWARD.minRewardMin
                ? `End now? You keep rewards for ${kept} minutes; only the focus power waits for a full session.`
                : `End now? Sessions under ${REWARD.minRewardMin} minutes give no rewards.`}
            </p>
            <div className="actions center">
              <button
                className="danger"
                onClick={() => {
                  sound.soft();
                  game().finishSession(false);
                }}
              >
                End
              </button>
              <button className="primary" onClick={() => setConfirmEnd(false)}>
                Keep going
              </button>
            </div>
          </div>
        )}
      </div>
      {mates.length > 0 && (
        <div className="mates" aria-label="Studying with you">
          {mates.slice(0, 5).map((p) => {
            const st = statusOf(p, now);
            return (
              <div key={p.uid} className={`mate st-${st}`}>
                <Face look={p.look} size={32} />
                <span>
                  <b>{p.name.split(' ')[0]}</b>
                  <small>{st === 'focus' ? (p.pose?.subj ?? 'focusing') : st === 'break' ? 'short break' : 'just sitting'}</small>
                </span>
              </div>
            );
          })}
        </div>
      )}
      <div className="reactions" aria-label="Reactions">
        {REACTIONS.map((n, i) => (
          <button key={n} className="reaction" onClick={() => say(`:e${n}`)} title={`React (${i + 1})`}>
            <span className="key">{i + 1}</span>
            <Emote n={n} scale={2} />
          </button>
        ))}
        <small>reactions only · chat waits for the break</small>
      </div>
    </>
  );
}
