import { useState } from 'react';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { firstName, hideStars, live, starsHidden, type Star } from '../net/townLive';
import { town } from '../net/town';
import { starSize, starSpot } from '../logic/stars';
import { formatMinutes } from '../logic/time';

const W = 400;
const H = 230;
const COLOURS = ['#ffe39a', '#c3ecf2', '#f4b0c0', '#d6c4f4', '#bfe8a8', '#ffd0a0'];

/** Through the telescope (tonight) or on the board (last night): each star a finished session, each person's stars
 *  joined into their own little constellation. */
export function StarSky({ which, onClose }: { which: 'tonight' | 'last'; onClose: () => void }) {
  const all = useStore(live, (s) => (which === 'tonight' ? s.stars : s.lastNight));
  const blocked = useStore(live, (s) => s.blocked);
  const me = useStore(town, (t) => t.me?.uid ?? '');
  const [picked, setPicked] = useState<Star | null>(null);
  const [hidden, setHidden] = useState(starsHidden());
  const stars = all.filter((s) => !blocked.includes(s.uid));
  const people = [...new Set(stars.map((s) => s.uid))];
  const colour = (uid: string) => COLOURS[people.indexOf(uid) % COLOURS.length];
  const name = (s: Star) => (s.uid === me ? 'you' : firstName(s.name));
  const brightest = [...stars].sort((a, b) => b.min - a.min).slice(0, 3);
  const at = (s: Star) => starSpot(s, W, H, people.indexOf(s.uid), people.length);
  // A few faint background specks, so even a quiet night is pretty.
  const specks = Array.from({ length: 40 }, (_, i) => starSpot({ id: `speck${i}`, uid: `sky${i % 7}` }, W, H));
  return (
    <Modal title={`${which === 'tonight' ? "Tonight's sky" : "Last night's sky"} · ${stars.length} star${stars.length === 1 ? '' : 's'}`} onClose={onClose}>
      <p className="lead">
        Each star is one finished session from someone in town. Each person's stars are joined into their own constellation, and longer sessions are bigger stars.
      </p>
      <svg className="star-sky" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${stars.length} stars`}>
        <defs>
          <radialGradient id="skyglow" cx="50%" cy="100%" r="90%">
            <stop offset="0%" stopColor="#3f4a80" />
            <stop offset="100%" stopColor="#1f2442" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill="url(#skyglow)" />
        {specks.map((p, i) => (
          <rect key={i} x={Math.round(p.x)} y={Math.round(p.y)} width={1} height={1} fill="#8a93c0" />
        ))}
        {people.map((uid) => {
          const mine = stars.filter((s) => s.uid === uid);
          const pts = mine.map(at);
          const first = pts[0];
          return (
            <g key={uid}>
              <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={colour(uid)} strokeOpacity={0.35} strokeWidth={1} />
              <text x={first.x + 6} y={first.y - 5} className="star-name" fill={colour(uid)}>
                {name(mine[0])}
              </text>
            </g>
          );
        })}
        {stars.map((s) => {
          const p = at(s);
          const r = [1, 2, 3.5][starSize(s.min)];
          const glow = brightest.includes(s);
          return (
            <g key={s.id} className="star" onClick={() => setPicked(s)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setPicked(s)} aria-label={`${name(s)}, ${s.min} minutes`}>
              <circle cx={p.x} cy={p.y} r={10} fill="transparent" />
              {glow && <circle cx={p.x} cy={p.y} r={r * 3} fill={colour(s.uid)} opacity={0.18} />}
              <rect x={p.x - r} y={p.y - 0.5} width={r * 2} height={1} fill={picked?.id === s.id ? '#ffffff' : colour(s.uid)} />
              <rect x={p.x - 0.5} y={p.y - r} width={1} height={r * 2} fill={picked?.id === s.id ? '#ffffff' : colour(s.uid)} />
            </g>
          );
        })}
      </svg>
      <p className="star-caption">
        {picked ? (
          <>
            <b>{name(picked) === 'you' ? 'You' : name(picked)}</b> · {formatMinutes(picked.min)}
            {picked.subject ? ` · ${picked.subject}` : ''}
          </>
        ) : stars.length ? (
          `The ${Math.min(3, stars.length)} brightest are the longest sessions. Tap a star to read it.`
        ) : (
          'A quiet sky. Every finished session adds a star.'
        )}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={hidden}
          onChange={(e) => {
            hideStars(e.target.checked);
            setHidden(e.target.checked);
          }}
        />
        Keep my future sessions out of the sky
      </label>
      <p className="hint">Only people in your town are in the sky, and anyone you've blocked is left out. Nothing is wiped: at dawn tonight's sky becomes the board's "last night's sky".</p>
    </Modal>
  );
}
