import { useState } from 'react';
import { useStore } from 'zustand';
import { gameStore, useGame } from '../store/store';
import { CAFE_MENU, menuItem, type MenuKind } from '../logic/cafe';
import { peers } from '../net/peers';
import { say } from '../net/together';
import { bus } from '../game/events';
import { sound } from './sound';
import { Modal } from './Modal';

const SECTIONS: [MenuKind, string][] = [
  ['drink', 'Drinks'],
  ['cake', 'Cakes'],
  ['home', 'Take home'],
];

/** Bea's chalk menu: buy a drink or a cake (it sits on your desk next session), or treat someone in the café. */
export function CafeMenu({ onClose }: { onClose: () => void }) {
  const coins = useGame((s) => s.coins);
  const treat = useGame((s) => s.treat);
  const here = useStore(peers, (s) => s.list).filter((p) => p.pose?.scene === 'cafe');
  const [pick, setPick] = useState<string | null>(null);
  const [forWhom, setForWhom] = useState<string>('me');
  const item = pick ? menuItem(pick) : undefined;

  const buy = () => {
    if (!item) return;
    const mine = forWhom === 'me' || item.kind === 'home';
    if (gameStore.getState().buyMenu(item.id, mine) !== 'ok') return bus.emit('toast', `That's ${item.price} coins: a little more studying first.`);
    sound.click();
    if (!mine) {
      // A treat for someone else: the café hears about it.
      const them = here.find((p) => p.uid === forWhom);
      say(`Treated ${them?.name.split(' ')[0] ?? 'a friend'} to a ${item.name.toLowerCase()} ☕`);
      bus.emit('toast', `Bea brings it over to ${them?.name.split(' ')[0] ?? 'them'}.`);
    } else bus.emit('toast', `Bea: "${item.line}"${item.kind === 'home' ? '' : ' It will sit on your desk next session.'}`);
    onClose();
  };

  return (
    <Modal title="Bea's menu" onClose={onClose}>
      <div className="chalk">
        {SECTIONS.map(([kind, title]) => (
          <section key={kind}>
            <h3>{title}</h3>
            {CAFE_MENU.filter((m) => m.kind === kind).map((m) => (
              <button key={m.id} className={pick === m.id ? 'chalk-row on' : 'chalk-row'} aria-pressed={pick === m.id} onClick={() => setPick(m.id)}>
                <span>{m.name}</span>
                <span className="num">{m.price} ●</span>
              </button>
            ))}
          </section>
        ))}
      </div>
      {treat && <p className="small muted">Waiting on your desk: {menuItem(treat)?.name.toLowerCase()}.</p>}
      {item && item.kind !== 'home' && here.length > 0 && (
        <div className="row">
          <span className="small">For</span>
          <button className="chip" aria-pressed={forWhom === 'me'} onClick={() => setForWhom('me')}>
            Me
          </button>
          {here.map((p) => (
            <button key={p.uid} className="chip" aria-pressed={forWhom === p.uid} onClick={() => setForWhom(p.uid)}>
              {p.name.split(' ')[0]}
            </button>
          ))}
        </div>
      )}
      <div className="actions">
        <span className="small">You have {coins} coins</span>
        <button className="ghost" onClick={onClose}>
          Just looking
        </button>
        <button className="primary" disabled={!item || coins < item.price} onClick={buy}>
          {item ? `Buy · ${item.price} coins` : 'Pick something'}
        </button>
      </div>
    </Modal>
  );
}
