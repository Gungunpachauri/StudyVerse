import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { game, MIST_MAX_STEPS, MODES, useGame } from '../store/store';
import type { ModeId, PowerId } from '../store/types';
import { Modal } from './Modal';
import { sound } from './sound';
import { useStore } from 'zustand';
import { TIME_SCALE } from '../config';
import { townsEnabled } from '../net/town';
import { ARBOUR_TABLE, firstName, groupEnd, groupNow, houseTable, isCampfire, live, startTable, tableRunning } from '../net/townLive';
import { CAMPFIRE_PX, ISLET_TABLE } from '../game/world/townMap';
import { onIslet } from '../game/scenes/townShore';
import { gardenSeatAt, peerInGarden } from '../game/world/gardenMap';
import { peers } from '../net/peers';
import { statusOf } from './Hud';
import { chairY, TOWN_DESKS, type DeskKind } from '../game/world/townLibrary';
import { Face } from './Face';

const LENGTHS = [15, 25, 45, 60];
const REMIND_KEY = 'studyverse-break-reminder';
export const breakReminder = () => localStorage.getItem(REMIND_KEY) === '1';
// Remembered between openings, so the usual setup is one click away.
const last: { subjectId: string | null; topicId: string | null; mode: ModeId | null; minutes: number; power: PowerId } = {
  subjectId: null,
  topicId: null,
  mode: null,
  minutes: 25,
  power: 'explore',
};
/** Pick the power the study panel starts on next time (the Mistwood arch in town). */
export function preferPower(p: PowerId) {
  last.power = p;
}

/** Where the study panel was opened: the library has shared tables; everywhere else you study at your seat. */
type Where = 'island' | 'library' | 'house' | 'cafe' | 'hub' | 'garden' | 'visit';
const SEAT_TITLES: Record<DeskKind, string> = {
  quiet: 'A quiet desk',
  pair: 'A table for two',
  long: 'The long table',
  us: 'The study desk',
};
const TITLES: Record<Where, string> = {
  library: 'A library study table',
  cafe: 'Study at the café',
  hub: 'Study at the Hub',
  garden: 'Study in the garden',
  house: 'Study at home',
  visit: 'Study here',
  island: 'Study right here',
};

export function StudyPanel({ onClose, where = 'library' }: { onClose: () => void; where?: Where }) {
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
  const [remind, setRemind] = useState(breakReminder);
  const [ownTimer, setOwnTimer] = useState(false);
  const sessions = useGame((s) => s.sessions);
  const hoursOf = (id: string) => {
    const m = sessions.reduce((t, x) => (x.subjectId === id ? t + x.minutes : t), 0);
    return m >= 60 ? `${Math.round(m / 6) / 10} h` : `${m} m`;
  };
  // Someone else focusing here (or, on the island, my partner anywhere): the together bonus.
  const peerList = useStore(peers, (s) => s.list);
  const buddyPeer = peerList.find((p) => statusOf(p) === 'focus' && (!townsEnabled || p.pose?.scene === (where === 'visit' ? 'house' : where)));
  const buddy = buddyPeer ? firstName(buddyPeer.name) : null;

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

  // Town library: a timer already running at this table can be joined, so everyone there finishes together.
  const desk = useStore(live, (s) => s.desk);
  const tables = useStore(live, (s) => s.tables);
  // Shared table timers are the library's own: everywhere else you study at your own pace.
  const seat = townsEnabled && where === 'library' && desk !== null ? TOWN_DESKS[desk] : undefined;
  // The garden's arbour table shares one timer the same way.
  const arbour = useStore(live, (s) => s.arbour) && townsEnabled && where === 'island';
  // Round the campfire the planned session is the shared timer: from its start to its end.
  const fireId = useStore(live, (s) => s.campfire);
  const fire = townsEnabled && where === 'island' && fireId ? live.getState().groups.find((g) => g.id === fireId) : undefined;
  const fireTimer = fire ? { by: fire.by, name: fire.name, startedAt: fire.at, endsAt: groupEnd(fire) } : undefined;
  // The Islet's blanket: two seats on one timer, like a library table.
  const islet = useStore(live, (s) => s.islet) && townsEnabled && where === 'island';
  // At home (or visiting a house): the house has one shared timer, so housemates can study together.
  const homeTable = townsEnabled && (where === 'house' || where === 'visit') ? houseTable() : null;
  const table = seat ? tables[seat.table] : arbour ? tables[ARBOUR_TABLE] : fire ? fireTimer : islet ? tables[ISLET_TABLE] : homeTable ? tables[homeTable] : undefined;
  // Who is at the table I'm about to sit at (for the join card).
  const seatMates = seat
    ? peerList.filter((p) => p.pose?.sitting && p.pose.scene === 'library' && TOWN_DESKS.some((d) => d.table === seat.table && Math.abs(p.pose!.x - d.x) < 8 && Math.abs(p.pose!.y - chairY(d)) < 6))
    : arbour
      ? peerList.filter((p) => p.pose?.sitting && peerInGarden(p.pose) && gardenSeatAt(p.pose.x, p.pose.y)?.group === 'arbour')
      : islet
        ? peerList.filter((p) => p.pose?.sitting && p.pose.scene === 'island' && onIslet(p.pose.x, p.pose.y))
      : fire
        ? peerList.filter((p) => p.pose?.sitting && p.pose.scene === 'island' && Math.hypot((p.pose.x - CAMPFIRE_PX.x) / 46, (p.pose.y - CAMPFIRE_PX.y) / 26) < 1.3)
        : homeTable
          ? peerList.filter((p) => statusOf(p) === 'focus')
          : [];
  const groups = useStore(live, (s) => s.groups);
  const groupOn = seat?.kind === 'long' ? groups.find((g) => !isCampfire(g) && groupNow(g)) : undefined;
  // Rounded up, so a timer with under a minute left can still be joined.
  const tableLeft = table && tableRunning(table) ? Math.ceil(((table.endsAt - Date.now()) * TIME_SCALE) / 60000) : 0;

  const start = (fixed?: number) => {
    const len = Math.min(180, Math.max(1, Math.round(fixed ?? minutes)));
    Object.assign(last, { subjectId, topicId: validTopic, mode, minutes: len, power });
    sound.start();
    game().startSession({ subjectId, topicId: validTopic, mode, power, plannedMin: len });
    // At home the first one to start sets the house timer; whoever starts next can join it.
    if (homeTable) startTable(homeTable, Date.now() + (len * 60000) / TIME_SCALE);
    onClose();
  };

  return (
    <Modal title={townsEnabled ? (seat ? SEAT_TITLES[seat.kind ?? 'pair'] : fire ? 'Study round the campfire' : islet ? 'Study on the Islet' : TITLES[where]) : 'The study desk'} onClose={onClose}>
      <p className="lead study-lead">Pick a length and start. Everything else is optional.</p>
      {townsEnabled && where === 'library' && tableLeft < 1 && (
        <p className="small table-hint">
          {seat?.kind === 'quiet' ? (
            <>
              <b>Quiet desk:</b> just you and your own timer. Nobody can sit beside you here.
            </>
          ) : seat?.kind === 'long' ? (
            <>
              <b>The long table:</b> up to six study together on one timer. Whoever sits down next joins it, and you all finish together.
              {groupOn && (
                <>
                  {' '}
                  On now: <b>{groupOn.title}</b> ({groupOn.min} min). Pick {groupOn.min} min to start it.
                </>
              )}
            </>
          ) : (
            <>
              <b>Table for two:</b> whoever sits opposite can join your timer, and you finish together.
            </>
          )}
        </p>
      )}
      {townsEnabled && where !== 'library' && (
        <p className="small table-hint">
          {where === 'island'
            ? arbour
              ? 'The arbour table shares one timer: whoever sits down next joins it, and you all finish together. '
              : 'You will study at the seat you are near (or at the library if none is close). '
            : homeTable
              ? 'Studying at home: anyone else in the house can join your timer, and you finish together. '
              : 'You will study at your seat (or the nearest free one). '}
          {!arbour && 'Want company? Library tables and the garden arbour share one timer, so everyone there finishes together.'}
        </p>
      )}
      {tableLeft >= 1 && !ownTimer && (
        <div className="table-join">
          <p className="small">
            {fire ? (
              <>
                <b>{fire.title}</b>, round the fire: everyone is on one timer and finishes together{Date.now() < fire.at ? ' (start a few minutes early if you like)' : ''}.
              </>
            ) : (
              <>A session is running{seatMates.length ? '' : ` (started by ${firstName(table!.name)})`}. Sit down to join it: you'll all finish together.</>
            )}
          </p>
          {seatMates.length > 0 && (
            <ul className="join-mates">
              {seatMates.map((p) => (
                <li key={p.uid}>
                  <Face look={p.look} size={28} />
                  <b>{firstName(p.name)}</b>
                  <small>{p.pose?.subj ?? 'focusing'}</small>
                </li>
              ))}
            </ul>
          )}
          <p className="join-time num">{tableLeft} min left</p>
          <div className="actions">
            <button className="primary" onClick={() => start(tableLeft)}>
              {fire ? 'Focus with the circle' : 'Join their timer'}
            </button>
            <button onClick={() => setOwnTimer(true)}>Sit with my own timer</button>
          </div>
        </div>
      )}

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

      <p className="field-label">Subject</p>
      {!adding ? (
        <div className="chips">
          {subjects.map((x) => (
            <button key={x.id} className="chip subj-chip" aria-pressed={subjectId === x.id} onClick={() => setSubjectId(subjectId === x.id ? null : x.id)}>
              <span className="subj" style={{ background: x.color }} />
              {x.name}
              <small className="num">{hoursOf(x.id)}</small>
            </button>
          ))}
          <button className="chip" onClick={() => setAdding(true)}>
            + New subject
          </button>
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

      <p className="field-label">
        Mode <span className="muted">(optional)</span>
      </p>
      <div className="chips">
        <button className="chip" aria-pressed={mode === null} onClick={() => setMode(null)}>
          None
        </button>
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

      <p className="field-label">Focus power</p>
      <div className="chips powers">
        <button
          className="chip power"
          aria-pressed={power === 'explore'}
          disabled={mistDone}
          title={mistDone ? 'All the mist is cleared for now' : 'Pip scouts new land while you focus'}
          onClick={() => setPower('explore')}
        >
          Explore the mist
          <small>{mistDone ? 'All the mist is cleared for now' : 'Pip scouts new land while you focus'}</small>
        </button>
        <button
          className="chip power"
          aria-pressed={power === 'grow'}
          title={anyPlanted ? 'Each planted plot grows a stage' : 'Plant a seed in the garden first'}
          onClick={() => setPower('grow')}
        >
          Grow the garden
          <small>{anyPlanted ? 'Each planted plot grows a stage' : 'Plant a seed in the garden first'}</small>
        </button>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={remind}
          onChange={(e) => {
            setRemind(e.target.checked);
            localStorage.setItem(REMIND_KEY, e.target.checked ? '1' : '0');
          }}
        />
        Start a break timer when it ends
      </label>
      {buddy && (
        <p className="together-line">
          <b>{buddy}</b> is studying too: together bonus +25%
        </p>
      )}

      <div className="actions">
        <button className="ghost" onClick={onClose}>
          Not now
        </button>
        <button className="primary" onClick={() => start()} disabled={!minutes || minutes < 1 || minutes > 180}>
          Start {minutes >= 1 && minutes <= 180 ? `${Math.round(minutes)}:00` : ''}
        </button>
      </div>
      {minutes > 180 && <p className="hint">Sessions can be up to 180 minutes.</p>}
    </Modal>
  );
}
