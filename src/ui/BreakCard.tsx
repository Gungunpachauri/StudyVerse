import { useEffect } from 'react';
import { TIME_SCALE } from '../config';
import { breakTime, endBreak, extendBreak } from '../store/breakTime';
import { formatClock } from '../logic/time';
import { bus } from '../game/events';
import { useGame } from '../store/store';
import { useNow } from './useNow';
import { sound } from './sound';

export { startBreak } from '../store/breakTime';

const IDEAS = ['water the garden', 'see if the café is busy', 'stretch and get some water', 'go say hi to someone', 'pet Pip', 'look out of a window'];

export function BreakCard() {
  const endsAt = breakTime((s) => s.endsAt);
  const active = useGame((s) => !!s.active);
  const now = useNow(500, endsAt !== null);
  const left = endsAt ? Math.max(0, ((endsAt - now) * TIME_SCALE) / 1000) : 0;

  useEffect(() => {
    if (active && endsAt) endBreak();
  }, [active, endsAt]);
  useEffect(() => {
    if (endsAt && left <= 0) {
      endBreak();
      // A soft bell. Nothing else happens.
      sound.soft();
      bus.emit('toast', 'Break time is up. Come back to your desk whenever you are ready.');
    }
  }, [endsAt, left]);

  if (!endsAt || active) return null;
  const a = Math.floor(endsAt / 1000) % IDEAS.length;
  return (
    <div className="break-card" role="status">
      <p className="break-title">Break · playtime</p>
      <div className="break-clock">{formatClock(left)}</div>
      <p className="break-text">
        Ideas: {IDEAS[a]}, {IDEAS[(a + 2) % IDEAS.length]}.
      </p>
      <div className="actions center">
        <button
          className="primary"
          onClick={() => {
            endBreak();
            bus.emit('open-study');
          }}
        >
          Back to desk
        </button>
        <button onClick={() => extendBreak(5)}>Longer break</button>
        <button className="ghost" onClick={endBreak}>
          Done
        </button>
      </div>
    </div>
  );
}
