import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { bus, hearing, type BusEvents } from '../game/events';
import { dayKey } from '../logic/time';
import { levelFromXp, levelProgress } from '../logic/rewards';
import { game, minutesOn, useGame } from '../store/store';
import type { SkyMode } from '../store/types';
import { myLook, say, together } from '../net/together';
import { peers, type Peer } from '../net/peers';
import { town, townsEnabled } from '../net/town';
import { townChat, visibleMsgs } from '../net/townChat';
import { friends } from '../net/friends';
import { dms } from '../net/dms';
import { emoteOf, EMOTE_COUNT } from '../game/world/bubble';
import { Account, AccountSession } from './Account';
import { Joystick } from './Joystick';
import { Face } from './Face';
import { GoalBar } from './TownSocial';
import { useNow } from './useNow';

// The HUD lives on the edges (Hearthlight, zones A to E): you top-left, the town top-right, who's here down the right,
// chat bottom-left and the satchel of things to do along the bottom. The middle third always belongs to the world.

const SKY_LABEL: Record<SkyMode, string> = { auto: 'Sky: real time', day: 'Sky: day', dusk: 'Sky: dusk', night: 'Sky: night' };
const SKY_NEXT: Record<SkyMode, SkyMode> = { auto: 'day', day: 'dusk', dusk: 'night', night: 'auto' };
export const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const ICON = (n: string) => `${import.meta.env.BASE_URL}art/ui/${n}.png`;
const EMOTE_URL = `${import.meta.env.BASE_URL}art/ninja/emotes.png`;

export function Icon({ name }: { name: string }) {
  return <img className="ico" src={ICON(name)} alt="" aria-hidden="true" />;
}

/** One emote from the strip, drawn as a CSS sprite. */
export function Emote({ n, scale = 3 }: { n: number; scale?: number }) {
  return (
    <span
      className="emote-pic"
      aria-hidden="true"
      style={{ width: 14 * scale, height: 13 * scale, backgroundImage: `url(${EMOTE_URL})`, backgroundSize: `${14 * EMOTE_COUNT * scale}px ${13 * scale}px`, backgroundPosition: `${-14 * n * scale}px 0` }}
    />
  );
}

export type Satchel = 'study' | 'map' | 'journal' | 'bag' | 'friends' | 'emote' | 'decorate';
const SATCHEL: { id: Satchel; label: string; key: string; icon: string }[] = [
  { id: 'study', label: 'Study', key: 'F', icon: 'hourglass' },
  { id: 'map', label: 'Map', key: 'M', icon: 'map' },
  { id: 'journal', label: 'Journal', key: 'J', icon: 'book' },
  { id: 'bag', label: 'Bag', key: 'B', icon: 'bag' },
  { id: 'friends', label: 'Friends', key: 'P', icon: 'friends' },
  { id: 'emote', label: 'Emote', key: 'Q', icon: 'wave' },
  { id: 'decorate', label: 'Decorate', key: 'H', icon: 'hammer' },
];
export const SATCHEL_KEYS: Record<string, Satchel> = Object.fromEntries(SATCHEL.map((s) => [s.key.toLowerCase(), s.id]));

/** A: me. Face, name, level and Focus XP. Click to change how you look. */
function PlayerPlate({ onLook }: { onLook: () => void }) {
  const xp = useGame((s) => s.xp);
  useGame((s) => s.look);
  const name = useStore(together, (s) => s.me?.name ?? 'You');
  return (
    <button className="plate" onClick={onLook} title="Your character">
      <Face look={myLook()} size={48} className="plate-face" />
      <span className="plate-body">
        <span className="plate-name">
          {name.split(' ')[0]} <span className="badge">{levelFromXp(xp)}</span>
        </span>
        <span className="bar">
          <i style={{ width: `${levelProgress(xp) * 100}%` }} />
        </span>
        <small>Focus XP {xp}</small>
      </span>
    </button>
  );
}

/** B: the town strip. Coins, today's focus, the clock and the menu; the town goal hangs below in a town. */
function TownStrip({ scene }: { scene: BusEvents['scene'] }) {
  const coins = useGame((s) => s.coins);
  const sky = useGame((s) => s.settings.sky);
  const goal = useGame((s) => s.settings.dailyGoalMin);
  const today = useGame((s) => minutesOn(s.sessions, dayKey(Date.now())));
  const now = useNow(15_000);
  const [menu, setMenu] = useState(false);
  const [goalOpen, setGoalOpen] = useState(true);
  useEffect(() => {
    setGoalOpen(true);
    const t = setTimeout(() => setGoalOpen(false), 6000);
    return () => clearTimeout(t);
  }, [scene]);
  const h = new Date(now).getHours();
  const night = h < 6 || h >= 19;
  return (
    <div className="strip">
      <div className="strip-row">
        <span className="hchip" title="Coins">
          <Icon name="coin" />
          <b className="num">{coins}</b>
        </span>
        <span className="hchip" title="Focus today">
          <Icon name="leaf" />
          <b className="num">
            {today}/{goal}
          </b>
        </span>
        <span className="hchip" title="Your time">
          <Icon name={night ? 'moon' : 'clock'} />
          <b className="num">{new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
        </span>
        <button className="hchip hchip-btn" aria-expanded={menu} onClick={() => setMenu((m) => !m)} title="Menu (Esc)">
          <Icon name="gear" />
        </button>
      </div>
      <AccountSession />
      {menu && (
        <div className="strip-menu" onClick={(e) => (e.target as HTMLElement).closest('button') && !(e.target as HTMLElement).closest('.account') && setMenu(false)}>
          {townsEnabled && <button onClick={() => bus.emit('open-town')}>Town</button>}
          {townsEnabled && <button onClick={() => bus.emit('open-town-chat')}>Town chat</button>}
          <button onClick={() => game().setSky(SKY_NEXT[sky])}>{SKY_LABEL[sky]}</button>
          <Account />
        </div>
      )}
      {townsEnabled && (
        <div className={`goal-card${goalOpen ? '' : ' folded'}`} onClick={() => setGoalOpen((o) => !o)} role="button" tabIndex={0} title="Town goal">
          {goalOpen ? <GoalBar /> : <Icon name="trophy" />}
        </div>
      )}
    </div>
  );
}

/** What someone is up to, from their pose: studying, on a break, or free. */
export function statusOf(p: Peer, now = Date.now()): 'focus' | 'break' | 'free' {
  if (p.pose?.focus && p.pose.focus > now) return 'focus';
  if (p.pose?.brk && p.pose.brk > now) return 'break';
  return 'free';
}
const STATUS_WORD = { focus: 'studying', break: 'on a break', free: 'free' } as const;

/** C: who is in the same place as me, ringed by status. Click a face to wave. */
function HereNow({ scene }: { scene: BusEvents['scene'] }) {
  const list = useStore(peers, (s) => s.list);
  const now = useNow(10_000);
  const here = list.filter((p) => p.pose && p.pose.scene === (scene === 'visit' ? 'house' : scene));
  if (!here.length) return null;
  return (
    <div className="here-now" aria-label="Here now">
      <small>Here now</small>
      {here.slice(0, 8).map((p) => {
        const st = statusOf(p, now);
        return (
          <button key={p.uid} className={`here-face st-${st}`} title={`${p.name}, ${STATUS_WORD[st]}. Click to wave.`} onClick={() => say(':e9')}>
            <Face look={p.look} size={36} />
          </button>
        );
      })}
    </div>
  );
}

/** D: the last few chat lines, on soft paper, fading when nothing is said for a while. Enter (or T) to type. */
interface Line {
  who: string;
  text: string;
  at: number;
}
function ChatLog({ onChat }: { onChat: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const now = useNow(2000, lines.length > 0);
  useEffect(() => {
    const add = (who: string, text: string, at: number) => setLines((l) => [...l.filter((x) => !(x.at === at && x.who === who)), { who, text, at }].slice(-3));
    const seen = new Map<string, number>();
    const offPeers = peers.subscribe((s) => {
      for (const p of s.list)
        if (p.say && seen.get(p.uid) !== p.say.at) {
          const first = !seen.has(p.uid);
          seen.set(p.uid, p.say.at);
          // Whispers in the library only reach your table (emotes reach everyone).
          const heard = emoteOf(p.say.text) !== null || hearing.hears(p.uid);
          if (heard && (!first || Date.now() - p.say.at < 15000)) add(p.name.split(' ')[0], p.say.text, Date.now());
        }
    });
    const offMe = together.subscribe((s, prev) => {
      if (s.mySay && s.mySay !== prev.mySay) add('You', s.mySay.text, Date.now());
    });
    // New town chat lines show here too (not my own; not from people I muted or blocked).
    const offTown = townChat.subscribe((s, prev) => {
      const me = town.getState().me?.uid;
      for (const m of visibleMsgs(s.msgs)) if (m.uid !== me && Date.now() - m.at < 15000 && !prev.msgs.some((x) => x.id === m.id)) add(`Town · ${m.name.split(' ')[0]}`, m.text, m.at);
    });
    return () => {
      offPeers();
      offMe();
      offTown();
    };
  }, []);
  const fresh = lines.filter((l) => now - l.at < 20000);
  return (
    <button className={`chat-log${fresh.length ? '' : ' idle'}`} onClick={onChat} title="Chat (Enter)">
      {fresh.length ? (
        fresh.map((l) => {
          const e = emoteOf(l.text);
          return (
            <span key={l.at + l.who} className="chat-line">
              <b>{l.who}:</b> {e === null ? l.text : <Emote n={e} scale={1} />}
            </span>
          );
        })
      ) : (
        <span className="chat-line muted">
          <Icon name="chat" /> {touch ? 'Tap to chat' : 'Press Enter to chat'}
        </span>
      )}
    </button>
  );
}

/** Q: pick an emote to show over your head. */
export function EmotePicker({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="emote-picker" role="dialog" aria-label="Emotes">
      {Array.from({ length: EMOTE_COUNT }, (_, n) => (
        <button
          key={n}
          className="emote-btn"
          onClick={() => {
            say(`:e${n}`);
            onClose();
          }}
          aria-label={`Emote ${n + 1}`}
        >
          <Emote n={n} />
        </button>
      ))}
    </div>
  );
}

/** E: the satchel bar, one button and key for each thing you can do. */
function SatchelBar({ onPick, atHome }: { onPick: (s: Satchel) => void; atHome: boolean }) {
  // Friend requests and unread messages wait on the Friends button.
  const news = useStore(friends, (f) => f.requests.length) + useStore(dms, (d) => Object.keys(d.unread).length);
  return (
    <nav className="satchel" aria-label="Actions">
      {SATCHEL.filter((s) => (s.id === 'decorate' ? atHome : s.id === 'friends' ? townsEnabled : true)).map((s) => (
        <button key={s.id} className={`slot${s.id === 'study' ? ' slot-main' : ''}`} onClick={() => onPick(s.id)} title={`${s.label} (${s.key})`}>
          <span className="key">{s.key}</span>
          <Icon name={s.icon} />
          <span className="slot-label">{s.label}</span>
          {s.id === 'friends' && news > 0 && (
            <span className="slot-news" aria-label={`${news} new`}>
              {news}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

export function Hud({ scene, onPick, onLook, onChat, emoting, onEmoteClose }: { scene: BusEvents['scene']; onPick: (s: Satchel) => void; onLook: () => void; onChat: () => void; emoting: boolean; onEmoteClose: () => void }) {
  const focusing = useGame((s) => !!s.active);
  if (focusing) return null;
  return (
    <>
      <PlayerPlate onLook={onLook} />
      <TownStrip scene={scene} />
      <HereNow scene={scene} />
      <ChatLog onChat={onChat} />
      <SatchelBar onPick={onPick} atHome={scene === 'house'} />
      {emoting && <EmotePicker onClose={onEmoteClose} />}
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

/** One line above the satchel: a message from the world, or the interaction hint. */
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

  if (toast) return <div className={`say toast-line${focusing ? ' low' : ''}`} aria-live="polite">{toast}</div>;
  if (!prompt || focusing) return null;
  return (
    <div className="say prompt-line" aria-live="polite">
      <span className="key">{touch ? 'Act' : 'E'}</span> {prompt}
    </div>
  );
}
