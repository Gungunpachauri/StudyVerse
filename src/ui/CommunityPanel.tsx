import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { bus } from '../game/events';
import { town } from '../net/town';
import { addEvent, cancelEvent, closeClub, community, dropStamp, goingTo, joinClub, startClub } from '../net/community';

const when = (at: number) => new Date(at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const localInput = (t: number) => new Date(t - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const stop = (e: KeyboardEvent) => e.stopPropagation();

/** Clubs, events and my study stamps. */
export function CommunityPanel({ onClose }: { onClose: () => void }) {
  const c = useStore(community);
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const owner = useStore(town, (t) => t.info?.owner === t.me?.uid);
  const [tab, setTab] = useState<'events' | 'clubs' | 'stamps'>('events');
  const [form, setForm] = useState({ title: '', at: localInput(Date.now() + 86_400_000), place: '', about: '', meets: '' });
  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const done = (ok: boolean) => (ok ? setForm({ ...form, title: '', place: '', about: '', meets: '' }) : bus.emit('toast', 'Could not save that.'));

  return (
    <Modal title="Clubs and events" onClose={onClose}>
      <div className="dm-form" role="tablist">
        {(['events', 'clubs', 'stamps'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'small' : 'ghost small'} onClick={() => setTab(k)}>
            {k === 'events' ? 'Events' : k === 'clubs' ? 'Clubs' : `My stamps (${c.stamps.length})`}
          </button>
        ))}
      </div>

      {tab === 'events' && (
        <>
          {c.events.length === 0 && <p className="hint">No events yet. Start one: a quiz night, a walk, a festival.</p>}
          <ul className="town-list people">
            {c.events.map((e) => {
              const going = e.going.includes(me);
              return (
                <li key={e.id}>
                  <b>{e.title}</b>
                  <span className="muted">
                    {when(e.at)}
                    {e.place && ` · ${e.place}`} · {e.going.length} going
                  </span>
                  <span className="people-tools">
                    <button className={going ? 'ghost small' : 'small'} onClick={() => void goingTo(e.id, !going)}>
                      {going ? 'Not going' : 'Going'}
                    </button>
                    {(e.by === me || owner) && (
                      <button className="ghost small" onClick={() => void cancelEvent(e.id)}>
                        Cancel
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <form className="dm-form" onSubmit={(ev) => (ev.preventDefault(), form.title.trim() && void addEvent(form.title, new Date(form.at).getTime(), form.place).then(done))}>
            <input value={form.title} maxLength={60} onChange={set('title')} onKeyDown={stop} placeholder="Event name" aria-label="Event name" />
            <input type="datetime-local" value={form.at} onChange={set('at')} onKeyDown={stop} aria-label="When" />
            <input value={form.place} maxLength={40} onChange={set('place')} onKeyDown={stop} placeholder="Where" aria-label="Where" />
            <button className="small" disabled={!form.title.trim()}>
              Add
            </button>
          </form>
        </>
      )}

      {tab === 'clubs' && (
        <>
          {c.clubs.length === 0 && <p className="hint">No clubs yet. Start one: early birds, a language club, exam buddies.</p>}
          <ul className="town-list people">
            {c.clubs.map((k) => {
              const inIt = k.members.includes(me);
              return (
                <li key={k.id}>
                  <b>{k.title}</b>
                  <span className="muted">
                    {k.meets && `${k.meets} · `}
                    {k.members.length} {k.members.length === 1 ? 'member' : 'members'}
                    {k.about && ` · ${k.about}`}
                  </span>
                  <span className="people-tools">
                    <button className={inIt ? 'ghost small' : 'small'} onClick={() => void joinClub(k.id, !inIt)}>
                      {inIt ? 'Leave' : 'Join'}
                    </button>
                    {(k.by === me || owner) && (
                      <button className="ghost small" onClick={() => void closeClub(k.id)}>
                        Close
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <form className="dm-form" onSubmit={(ev) => (ev.preventDefault(), form.title.trim() && void startClub(form.title, form.about, form.meets).then(done))}>
            <input value={form.title} maxLength={40} onChange={set('title')} onKeyDown={stop} placeholder="Club name" aria-label="Club name" />
            <input value={form.meets} maxLength={60} onChange={set('meets')} onKeyDown={stop} placeholder="Meets (e.g. 7 am daily)" aria-label="When it meets" />
            <input value={form.about} maxLength={120} onChange={set('about')} onKeyDown={stop} placeholder="About" aria-label="About" />
            <button className="small" disabled={!form.title.trim()}>
              Start
            </button>
          </form>
        </>
      )}

      {tab === 'stamps' && (
        <>
          <p className="hint">Study stamps from people you studied with. Give one from the people list in the town panel. You can quietly remove any stamp; they aren't told.</p>
          <ul className="town-list people">
            {c.stamps.map((s) => (
              <li key={s.from + s.day}>
                <span aria-hidden="true">★</span>
                <b>{s.name}</b> <span className="muted">
                  {s.day}
                  {s.what && ` · ${s.what}`}
                </span>
                <span className="people-tools">
                  <button className="ghost small" onClick={() => void dropStamp(s)}>
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
