import { useEffect, useState } from 'react';
import { bus, type DecorState } from '../game/events';

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** The bar at the bottom while decorating the house: what is happening and the buttons for it. */
export function DecorBar({ onShop, hidden }: { onShop: () => void; hidden: boolean }) {
  const [state, setState] = useState<DecorState>({ mode: 'off' });
  useEffect(() => bus.on('decor-state', setState), []);

  if (state.mode === 'off' || hidden) return null;
  if (state.mode === 'arrange')
    return (
      <div className="decor-bar">
        <span>{touch ? 'Tap' : 'Click'} a piece you bought to move it.</span>
        <div className="decor-actions">
          <button onClick={onShop}>Catalogue</button>
          <button className="primary" onClick={() => bus.emit('decor-cmd', 'done')}>
            Done
          </button>
        </div>
      </div>
    );
  return (
    <div className="decor-bar">
      <span>
        <b>{state.name}</b>
        {state.valid ? '' : ': it does not fit here'}
        <small>{touch ? 'Tap where it should go, then tap it again to put it down.' : 'Move the mouse or use the arrow keys. Click or press E to put it down.'}</small>
      </span>
      <div className="decor-actions">
        <button onClick={() => bus.emit('decor-cmd', 'away')}>Put away</button>
        <button className="primary" disabled={!state.valid} onClick={() => bus.emit('decor-cmd', 'put')}>
          Put it here
        </button>
      </div>
    </div>
  );
}
