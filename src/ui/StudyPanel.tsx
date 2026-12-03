import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { game, MIST_MAX_STEPS, MODES, useGame } from '../store/store';
import type { ModeId, PowerId } from '../store/types';
import { Modal } from './Modal';
import { sound } from './sound';

const LENGTHS = [15, 25, 30, 45, 50, 60];
// Remembered between openings, so the usual setup is one click away.
const last: { subjectId: string | null; topicId: string | null; mode: ModeId | null; minutes: number; power: PowerId } = {
  subjectId: null,
  topicId: null,
  mode: null,
  minutes: 25,
  power: 'explore',
};

export function StudyPanel({ onClose }: { onClose: () => void }) {
  const subjects = useGame(useShallow((s) => s.subjects.filter((x) => !x.archived)));
  const mistDone = useGame((s) => s.mistSteps >= MIST_MAX_STEPS);
  const anyPlanted = useGame((s) => s.plots.some((p) => p.kind && p.stage < 3));

  const [subjectId, setSubjectId] = useState<string | null>(subjects.some((s) => s.id === last.subjectId) ? last.subjectId : null);
  const [topicId, setTopicId] = useState<string | null>(last.topicId);
  const [mode, setMode] = useState<ModeId | null>(last.mode);
  const [minutes, setMinutes] = useState(last.minutes);
  const [custom, setCustom] = useState(LENGTHS.includes(last.minutes) ? '' : String(last.minutes));
  const [power, setPower] = useState<PowerId>(mistDone ? 'grow' : last.power);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  const subject = subjects.find((s) => s.id === subjectId) ?? null;
  const topics = useMemo(() => subject?.topics.filter((t) => !t.done) ?? [], [subject]);
  const validTopic = topics.some((t) => t.id === topicId) ? topicId : null;

  const addSubject = () => {
    const id = game().addSubject(newName);
    if (id) {
      setSubjectId(id);
      setNewName('');
      setAdding(false);
    }
  };

  const start = () => {
    const len = Math.min(180, Math.max(1, Math.round(minutes)));
    Object.assign(last, { subjectId, topicId: validTopic, mode, minutes: len, power });
    sound.start();
    game().startSession({ subjectId, topicId: validTopic, mode, power, plannedMin: len });
    onClose();
  };

  return (
    <Modal title="The study desk" onClose={onClose}>
      <p className="lead">What are you focusing on? Everything here is optional except the length.</p>

      <label className="field-label" htmlFor="subject">
        Subject
      </label>
      {!adding ? (
        <div className="row-inline">
          <select id="subject" value={subjectId ?? ''} onChange={(e) => (e.target.value === '__new' ? setAdding(true) : setSubjectId(e.target.value || null))}>
            <option value="">No subject, just focus</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="__new">+ Create a new subject…</option>
          </select>
          {subject && <span className="swatch" style={{ background: subject.color }} />}
        </div>
      ) : (
        <form
          className="row-inline"
          onSubmit={(e) => {
            e.preventDefault();
            addSubject();
          }}
        >
          <input id="subject" autoFocus maxLength={40} placeholder="For example Japanese, UPSC, Piano, Reading" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" disabled={!newName.trim()}>
            Add
          </button>
          <button type="button" className="ghost" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </form>
      )}

      {topics.length > 0 && (
        <>
          <label className="field-label" htmlFor="topic">
            Topic
          </label>
          <select id="topic" value={validTopic ?? ''} onChange={(e) => setTopicId(e.target.value || null)}>
            <option value="">Any topic</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </>
      )}

      <p className="field-label">Mode</p>
      <div className="chips">
        {MODES.map((m) => (
          <button
            key={m.id}
            className="chip"
            aria-pressed={mode === m.id}
            title={m.hint}
            onClick={() => {
              const next = mode === m.id ? null : m.id;
              setMode(next);
              if (next) {
                setMinutes(m.defaultMin);
                setCustom('');
              }
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <p className="field-label">Length</p>
      <div className="chips">
        {LENGTHS.map((l) => (
          <button
            key={l}
            className="chip"
            aria-pressed={!custom && minutes === l}
            onClick={() => {
              setMinutes(l);
              setCustom('');
            }}
          >
            {l} min
          </button>
        ))}
        <input
          className="custom-min"
          inputMode="numeric"
          aria-label="Custom length in minutes"
          placeholder="Custom"
          value={custom}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 3);
            setCustom(v);
            if (v) setMinutes(Number(v));
          }}
        />
      </div>

      <p className="field-label">Your focus powers</p>
      <div className="chips powers">
        <button className="chip power" aria-pressed={power === 'explore'} disabled={mistDone} onClick={() => setPower('explore')}>
          Explore the mist
          <small>{mistDone ? 'All the mist is cleared for now' : 'Pip scouts new land while you focus'}</small>
        </button>
        <button className="chip power" aria-pressed={power === 'grow'} onClick={() => setPower('grow')}>
          Grow the garden
          <small>{anyPlanted ? 'Each planted plot grows a stage' : 'Plant a seed in the garden first'}</small>
        </button>
      </div>

      <div className="actions">
        <button className="primary" onClick={start} disabled={!minutes || minutes < 1 || minutes > 180}>
          Start {Math.round(minutes) || ''} minutes
        </button>
        <button className="ghost" onClick={onClose}>
          Not now
        </button>
      </div>
      {minutes > 180 && <p className="hint">Sessions can be up to 180 minutes.</p>}
    </Modal>
  );
}
