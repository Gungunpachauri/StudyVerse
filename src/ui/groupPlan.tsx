import { useState } from 'react';
import { useStore } from 'zustand';
import { bus } from '../game/events';
import { myHousehold, town } from '../net/town';
import { campfireClash, GROUP_TITLE_MAX, inviteToGroup, live, planGroup, type GroupSession } from '../net/townLive';

// Planning group sessions (the long table or the campfire), shared by the noticeboard and the campfire sign.

/** "today 20:00", "tomorrow 09:30", "Thu 18 Dec 20:00". */
export const startText = (at: number) => {
  const d = new Date(at);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400000);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
};
/** The next whole half hour from now, as "HH:MM" for the time field. */
export const nextHalfHour = () => {
  const d = new Date(Math.ceil((Date.now() + 5 * 60000) / 1800000) * 1800000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** Start times every 15 minutes, as "HH:MM", shown like "2:30 pm"; for today only the ones still ahead. */
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const timeLabel = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const timesFor = (day: number) => {
  if (day > 0) return TIMES;
  const d = new Date();
  const now = d.getHours() * 60 + d.getMinutes();
  return TIMES.filter((t) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m > now;
  });
};
/** The next seven days, for the day picker (0 = today). */
const DAYS = Array.from({ length: 7 }, (_, i) => i);
const dayName = (i: number) =>
  i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(Date.now() + i * 86400000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** Plan a group session: what for, when, how long, and (for the campfire) how many seats. */
export function GroupPlanForm({ campfireOnly = false, onPlanned }: { campfireOnly?: boolean; onPlanned?: (id: string) => void }) {
  const groups = useStore(live, (s) => s.groups);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState<'table' | 'campfire'>(campfireOnly ? 'campfire' : 'table');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState(nextHalfHour);
  const [min, setMin] = useState(campfireOnly ? 50 : 45);
  const [seats, setSeats] = useState(8);
  const [busy, setBusy] = useState(false);
  const campfire = place === 'campfire';
  // The time shown (and used): the one picked, or the first one still ahead on that day.
  const shown = timesFor(day).includes(time) ? time : (timesFor(day)[0] ?? time);
  return (
    <form
      className="note-form group-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const [h, m] = shown.split(':').map(Number);
        const at = new Date();
        at.setDate(at.getDate() + day);
        at.setHours(h, m, 0, 0);
        if (!title.trim() || busy || Number.isNaN(at.getTime())) return;
        if (at.getTime() < Date.now() - 5 * 60000) return bus.emit('toast', 'That time has already passed today. Pick a later time or another day.');
        const clash = campfire ? campfireClash(groups, at.getTime(), min) : null;
        if (clash) return bus.emit('toast', `There is already a campfire then: "${clash.title}", ${startText(clash.at)}. Pick another time.`);
        setBusy(true);
        try {
          const id = await planGroup(title, at.getTime(), min, campfire ? { seats } : undefined);
          if (id !== false) {
            setTitle('');
            if (campfire) bus.emit('toast', 'Your campfire is planned. The fire lights itself 5 minutes before the start.');
            onPlanned?.(id);
          }
        } catch {
          bus.emit('toast', 'The session did not save. Try again in a moment.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <input value={title} maxLength={GROUP_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="What for? e.g. Exam week, maths" aria-label="Session name" />
      {!campfireOnly && (
        <select value={place} onChange={(e) => setPlace(e.target.value as 'table' | 'campfire')} aria-label="Where">
          <option value="table">Long table (6)</option>
          <option value="campfire">Campfire</option>
        </select>
      )}
      <select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Day">
        {DAYS.map((i) => (
          <option key={i} value={i}>
            {dayName(i)}
          </option>
        ))}
      </select>
      <select value={shown} onChange={(e) => setTime(e.target.value)} aria-label="Start time">
        {timesFor(day).map((t) => (
          <option key={t} value={t}>
            {timeLabel(t)}
          </option>
        ))}
      </select>
      <select value={min} onChange={(e) => setMin(Number(e.target.value))} aria-label="Length">
        {(campfire ? [25, 50, 90] : [25, 45, 60, 90]).map((m) => (
          <option key={m} value={m}>
            {m} min
          </option>
        ))}
      </select>
      {campfire && (
        <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} aria-label="Seats">
          {[4, 6, 8].map((n) => (
            <option key={n} value={n}>
              {n} seats
            </option>
          ))}
        </select>
      )}
      <button className="primary" disabled={busy || !title.trim()}>
        Plan it
      </button>
    </form>
  );
}

/** The host's invite picker: a note with an "I'm in" button in another household's mailbox. */
export function InviteSelect({ g }: { g: GroupSession }) {
  const households = useStore(town, (s) => s.households);
  const mine = myHousehold()?.id;
  const others = Object.values(households).filter((h) => h.id !== mine);
  const [sent, setSent] = useState<string[]>([]);
  if (!others.length) return null;
  return (
    <select
      className="invite-select"
      value=""
      aria-label="Invite a household"
      onChange={async (e) => {
        const hh = e.target.value;
        if (!hh) return;
        const ok = await inviteToGroup(hh, g, startText(g.at)).catch(() => false);
        if (ok) {
          setSent((s) => [...s, hh]);
          bus.emit('toast', `Invitation left in ${households[hh]?.name ?? 'their'} mailbox.`);
        } else bus.emit('toast', 'The invitation did not send. Try again in a moment.');
      }}
    >
      <option value="">Invite…</option>
      {others.map((h) => (
        <option key={h.id} value={h.id} disabled={sent.includes(h.id)}>
          {h.name}
          {sent.includes(h.id) ? ' (invited)' : ''}
        </option>
      ))}
    </select>
  );
}
