import { useState } from 'react';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { bus } from '../game/events';
import { myHousehold, town } from '../net/town';
import { live } from '../net/townLive';
import { joinVoice, leaveVoice, setMic, voice } from '../net/voice';
import { addPlan, addPromise, house, joinPromise, keepPromise, lit, removePlan, removePromise } from '../net/household';
import { dayKey } from '../logic/time';

const firstName = (uid: string) => (town.getState().members.find((m) => m.uid === uid)?.name ?? 'Someone').split(' ')[0];

/** Inside a house: voice (residents and let-in visitors) and, for residents, the house plans. */
export function HouseBar() {
  const place = useStore(live, (l) => l.place);
  const v = useStore(voice);
  const resident = useStore(town, (t) => !!place && myHousehold(t)?.id === place.slice(6));
  const [plans, setPlans] = useState(false);
  if (!place?.startsWith('house-')) return null;
  const others = Object.entries(v.others);

  return (
    <div className="house-bar">
      {v.hh ? (
        <>
          <button className="small" aria-pressed={v.micOn} onClick={() => setMic(!v.micOn)}>
            {v.micOn ? 'Mic on' : 'Mic off'}
          </button>
          <button className="ghost small" onClick={leaveVoice}>
            Leave voice
          </button>
          <small>{others.length ? others.map(([u, ok]) => `${firstName(u)}${ok ? '' : ' (connecting)'}`).join(', ') : 'Nobody else has voice on yet.'}</small>
        </>
      ) : (
        <button className="small" onClick={() => void joinVoice().then((ok) => !ok && bus.emit('toast', voice.getState().error ?? 'Voice could not start.'))}>
          Voice
        </button>
      )}
      {v.error && <small>{v.error}</small>}
      {resident && (
        <button className="ghost small" onClick={() => setPlans(true)}>
          Plans and promises
        </button>
      )}
      {plans && <HousePlans onClose={() => setPlans(false)} />}
    </div>
  );
}

const when = (at: number) => new Date(at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The household calendar and shared promises. */
function HousePlans({ onClose }: { onClose: () => void }) {
  const h = useStore(house);
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const [title, setTitle] = useState('');
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [min, setMin] = useState(60);
  const [promise, setPromise] = useState('');
  const today = dayKey(Date.now());

  return (
    <Modal title="Plans and promises" onClose={onClose}>
      <h3>Our calendar</h3>
      {h.plans.length === 0 && <p className="hint">Nothing planned yet. Add study sessions, exams or a movie night.</p>}
      <ul className="town-list people">
        {h.plans.map((p) => (
          <li key={p.id}>
            <b>{p.title}</b> <span className="muted">
              {when(p.at)} · {p.min} min · {p.by === me ? 'you' : firstName(p.by)}
            </span>
            <span className="people-tools">
              <button className="ghost small" onClick={() => void removePlan(p.id)}>
                Remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="dm-form"
        onSubmit={(e) => {
          e.preventDefault();
          const t = new Date(at).getTime();
          if (title.trim() && t) void addPlan(title, t, min).then((ok) => (ok ? setTitle('') : bus.emit('toast', 'Could not add that plan.')));
        }}
      >
        <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="What?" aria-label="Plan" onKeyDown={(e) => e.stopPropagation()} />
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="When" onKeyDown={(e) => e.stopPropagation()} />
        <select value={min} onChange={(e) => setMin(Number(e.target.value))} aria-label="How long">
          {[30, 60, 90, 120, 180].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
        <button className="small" disabled={!title.trim()}>
          Add
        </button>
      </form>

      <h3>Shared promises</h3>
      <p className="hint">Promise something together. When everyone who joined keeps it, the house lantern lights.</p>
      <ul className="town-list people">
        {h.promises.map((p) => {
          const joined = p.who.includes(me);
          const kept = p.kept.includes(me);
          return (
            <li key={p.id}>
              <span aria-hidden="true">{lit(p) ? '🏮' : '○'}</span>
              <b>{p.title}</b>
              <span className="muted">
                {p.day === today ? 'today' : p.day} · {p.who.map((u) => `${u === me ? 'you' : firstName(u)}${p.kept.includes(u) ? ' ✓' : ''}`).join(', ')}
              </span>
              <span className="people-tools">
                {!joined && (
                  <button className="small" onClick={() => void joinPromise(p.id)}>
                    Join
                  </button>
                )}
                {joined && !kept && (
                  <button className="small" onClick={() => void keepPromise(p.id)}>
                    I kept it
                  </button>
                )}
                {p.by === me && (
                  <button className="ghost small" onClick={() => void removePromise(p.id)}>
                    Remove
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <form
        className="dm-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (promise.trim()) void addPromise(promise).then((ok) => ok && setPromise(''));
        }}
      >
        <input value={promise} maxLength={60} onChange={(e) => setPromise(e.target.value)} placeholder="e.g. Everyone studies 2 hours tonight" aria-label="Promise" onKeyDown={(e) => e.stopPropagation()} />
        <button className="small" disabled={!promise.trim()}>
          Promise
        </button>
      </form>
    </Modal>
  );
}
