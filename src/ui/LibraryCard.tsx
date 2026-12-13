import { useStore } from 'zustand';
import { useGame } from '../store/store';
import { myLook, together } from '../net/together';
import { town, townsEnabled } from '../net/town';
import { live, QUIET_HOUR, signQuiet } from '../net/townLive';
import { bus } from '../game/events';
import { Face } from './Face';
import { Modal } from './Modal';

const hour = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

/** The front desk: your library card. Your stats here, the month's stamps (missing days stay blank), the quiet hour. */
export function LibraryCard({ onClose }: { onClose: () => void }) {
  const sessions = useGame((s) => s.sessions);
  const created = useGame((s) => s.createdAt);
  useGame((s) => s.look);
  const name = useStore(together, (s) => s.me?.name ?? 'You');
  const townName = useStore(town, (s) => s.info?.name ?? 'Hearthollow');
  const me = useStore(town, (s) => s.me?.uid);
  const quiet = useStore(live, (s) => s.quiet);

  const here = sessions.filter((s) => s.place === 'library');
  const minutes = here.reduce((t, s) => t + s.minutes, 0);
  const shared = here.filter((s) => s.together).length;
  const seats = new Map<string, number>();
  for (const s of here) if (s.seat) seats.set(s.seat, (seats.get(s.seat) ?? 0) + s.minutes);
  const favourite = [...seats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const now = new Date();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const stamped = new Set(here.filter((s) => new Date(s.startedAt).getMonth() === now.getMonth() && new Date(s.startedAt).getFullYear() === now.getFullYear()).map((s) => new Date(s.startedAt).getDate()));
  const signed = !!me && quiet.includes(me);

  return (
    <Modal title="Library card" onClose={onClose}>
      <div className="lib-card">
        <p className="lib-town">{townName} Library</p>
        <div className="lib-who">
          <Face look={myLook()} size={56} />
          <div>
            <b>{name.split(' ')[0]}</b>
            <small>member since {new Date(created).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</small>
          </div>
        </div>
        <div className="lib-stats">
          <div>
            <small>Hours here</small>
            <b className="num">{Math.round(minutes / 6) / 10} h</b>
          </div>
          <div>
            <small>Shared sessions</small>
            <b className="num">{shared}</b>
          </div>
          <div>
            <small>Favourite seat</small>
            <b>{favourite ?? 'not yet'}</b>
          </div>
        </div>
        <p className="lib-label">Stamped this month</p>
        <div className="stamps" aria-label={`Studied here on ${stamped.size} days this month`}>
          {Array.from({ length: days }, (_, i) => (
            <span key={i} className={stamped.has(i + 1) ? 'stamp on' : 'stamp'} title={`${i + 1}`}>
              {stamped.has(i + 1) ? '✦' : ''}
            </span>
          ))}
        </div>
        <p className="small muted">A brass stamp for every day you studied here. Missing days stay blank; they never turn red.</p>
        {townsEnabled && (
          <div className="lib-quiet">
            <div>
              <small>Quiet hour today</small>
              <b>
                {hour(QUIET_HOUR.from)} to {hour(QUIET_HOUR.to)} · {quiet.length} signed up
              </b>
            </div>
            <button className={signed ? '' : 'primary'} onClick={() => signQuiet(!signed).catch(() => bus.emit('toast', 'That did not save. Try again in a moment.'))}>
              {signed ? 'Signed up ✓' : 'Sign up'}
            </button>
          </div>
        )}
      </div>
      <div className="actions">
        <button className="ghost" onClick={() => bus.emit('toast', 'The lost and found has one green scarf and a very old bookmark. Nothing of yours.')}>
          Lost and found
        </button>
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
