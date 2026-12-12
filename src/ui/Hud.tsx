import { useEffect, useState } from 'react';
import { bus } from '../game/events';
import { dayKey } from '../logic/time';
import { levelFromXp, levelProgress } from '../logic/rewards';
import { game, minutesOn, useGame } from '../store/store';
import type { SkyMode } from '../store/types';
import { Account } from './Account';
import { Joystick } from './Joystick';

const SKY_LABEL: Record<SkyMode, string> = { auto: 'Sky: real time', day: 'Sky: day', dusk: 'Sky: dusk', night: 'Sky: night' };
const SKY_NEXT: Record<SkyMode, SkyMode> = { auto: 'day', day: 'dusk', dusk: 'night', night: 'auto' };
const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function Hud({ onStudy, onJournal, onLook, onMap, onDecorate, onChat }: { onStudy: () => void; onJournal: () => void; onLook: () => void; onMap?: () => void; onDecorate?: () => void; onChat: () => void }) {
  const xp = useGame((s) => s.xp);
  const coins = useGame((s) => s.coins);
  const sky = useGame((s) => s.settings.sky);
  const goal = useGame((s) => s.settings.dailyGoalMin);
  const today = useGame((s) => minutesOn(s.sessions, dayKey(Date.now())));
  const focusing = useGame((s) => !!s.active);
  // Phones: the tools fold into a menu.
  const [menu, setMenu] = useState(false);

  if (focusing) return null;
  return (
    <>
      <div className="hud">
        <span className="pill" title={`${xp} Focus XP`}>
          Lv <b>{levelFromXp(xp)}</b>
          <span className="mini-bar">
            <i style={{ width: `${levelProgress(xp) * 100}%` }} />
          </span>
        </span>
        <span className="pill">
          Coins <b>{coins}</b>
        </span>
        <span className="pill">
          Today <b>{today}</b>/{goal} min
        </span>
      </div>
      <div className={`tools${menu ? ' open' : ''}`}>
        <button className="primary" onClick={onStudy}>
          Study now
        </button>
        <button className="menu-toggle" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          {menu ? 'Close' : 'Menu'}
        </button>
        <div
          className="tool-list"
          onClick={(e) => {
            // Picking a tool closes the menu (the account button opens its own options instead).
            const b = (e.target as HTMLElement).closest('button');
            if (b && !b.closest('.account')) setMenu(false);
          }}
        >
        <button onClick={onJournal}>Journal</button>
        <button onClick={onLook}>Character</button>
        {onDecorate && <button onClick={onDecorate}>Decorate</button>}
        <button onClick={onChat} title="Say something (T)">
          Chat
        </button>
        {onMap && (
          <button onClick={onMap} title="Map (M)">
            Map
          </button>
        )}
        <button className="ghost" onClick={() => game().setSky(SKY_NEXT[sky])}>
          {SKY_LABEL[sky]}
        </button>
        <Account />
        </div>
      </div>
      {touch && (
        <>
          <Joystick />
          <button className="act" aria-label="Interact" onClick={() => bus.emit('act')}>
            Act
          </button>
        </>
      )}
    </>
  );
}

/** One line at the bottom: a message from the world, or the interaction hint. */
export function SpeechLine() {
  const [toast, setToast] = useState('');
  const [prompt, setPrompt] = useState('');
  const focusing = useGame((s) => !!s.active);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offToast = bus.on('toast', (t) => {
      setToast(t);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(''), 4500);
    });
    const offPrompt = bus.on('prompt', setPrompt);
    return () => {
      offToast();
      offPrompt();
      clearTimeout(timer);
    };
  }, []);

  const text = toast || (prompt && !focusing ? `${touch ? 'Tap Act' : 'Press E'}: ${prompt}` : '');
  if (!text) return null;
  return (
    <div className={`say${focusing ? ' low' : ''}`} aria-live="polite">
      {text}
    </div>
  );
}
