import { useEffect, useState } from 'react';
import { TIME_SCALE } from '../config';
import { activeMinutes, formatClock } from '../logic/time';
import { REWARD } from '../logic/rewards';
import { game, MODES, subjectById, useGame } from '../store/store';
import { useNow } from './useNow';
import { sound } from './sound';
import { TableMates } from './TableMates';

/** The timer shown on top of the world while a session runs. */
export function FocusCard() {
  const active = useGame((s) => s.active);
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

  if (!active) return null;
  const subject = subjectById(subjects, active.subjectId);
  const topic = subject?.topics.find((t) => t.id === active.topicId);
  const mode = MODES.find((m) => m.id === active.mode);
  const label = [subject?.name ?? 'Focus', topic?.name, mode?.label].filter(Boolean).join(' · ');
  const paused = active.pausedAt !== null;
  const kept = Math.floor(done);

  return (
    <div className="focus-card" role="timer" aria-live="off">
      <p className="focus-label">
        <b style={{ color: subject?.color }}>{label}</b>
        <span className="focus-power">{active.power === 'explore' ? 'Pip is exploring the mist' : 'Your garden is growing'}</span>
        <TableMates />
      </p>
      <div className="focus-row">
        <div className="focus-time">{formatClock(remainingSec)}</div>
        <span className="bar">
          <i style={{ width: `${Math.min(100, (done / active.plannedMin) * 100)}%`, background: subject?.color }} />
        </span>
        {!confirmEnd && (
          <div className="actions">
            {paused ? (
              <button className="primary" onClick={() => game().resume()}>
                Resume
              </button>
            ) : (
              <button onClick={() => game().pause()}>Pause</button>
            )}
            <button className="ghost" onClick={() => setConfirmEnd(true)}>
              End early
            </button>
          </div>
        )}
      </div>
      {paused && <p className="hint">Paused. Paused time does not count.</p>}
      {confirmEnd && (
        <div className="confirm">
          <p>
            {kept >= REWARD.minRewardMin
              ? `End now? You keep rewards for ${kept} minutes, but the focus power needs a finished session.`
              : `End now? Sessions under ${REWARD.minRewardMin} minutes give no rewards.`}
          </p>
          <div className="actions center">
            <button
              onClick={() => {
                sound.soft();
                game().finishSession(false);
              }}
            >
              End session
            </button>
            <button className="primary" onClick={() => setConfirmEnd(false)}>
              Keep going
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
