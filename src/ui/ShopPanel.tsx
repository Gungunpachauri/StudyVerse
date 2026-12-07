import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { bus } from '../game/events';
import { game, useGame } from '../store/store';
import { CATALOGUE, HOME_CATEGORIES, SHOP_ITEMS, type HomeCategory, type ShopItem } from '../logic/home';
import { roomItemCanvas, roomItemSize } from '../game/art/generate';

type Tab = HomeCategory | 'Our things';

/** A picture of a piece of furniture, as big as fits in its card. */
function ItemPicture({ item }: { item: ShopItem }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = roomItemSize(item);
  const scale = Math.max(1, Math.min(3, Math.floor(72 / Math.max(w, h))));
  useEffect(() => {
    const c = ref.current;
    const art = roomItemCanvas(item, scale);
    if (!c || !art) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(art, 0, 0);
  }, [item, scale]);
  return <canvas ref={ref} className="shop-pic" width={w * scale} height={h * scale} aria-hidden="true" />;
}

/** The furniture catalogue: buy pieces with coins, and place the ones put away. */
export function ShopPanel({ onClose }: { onClose: () => void }) {
  const coins = useGame((s) => s.coins);
  const home = useGame((s) => s.home);
  const [tab, setTab] = useState<Tab>('Plants');
  const [msg, setMsg] = useState('');
  const stored = home.filter((h) => !h.placed);

  const place = (id: string) => {
    onClose();
    bus.emit('place', id);
  };
  const buy = (item: ShopItem) => {
    const r = game().buyItem(item);
    if (r === 'no-coins') setMsg(`You need ${CATALOGUE[item].price - coins} more coins for that. Focus sessions earn coins.`);
    else if (r === 'full') setMsg('The house is full. Put something away to make room.');
    else place(r.id);
  };

  return (
    <Modal title="Furniture catalogue" onClose={onClose} wide>
      <p className="muted shop-intro">
        You have <b>{coins}</b> coins. New things go straight into our house: pick a spot and put them down. Whatever you place, your partner sees too.
      </p>
      <div className="tabs" role="tablist">
        {[...HOME_CATEGORIES, 'Our things' as const].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
            {t === 'Our things' && stored.length ? `${t} (${stored.length})` : t}
          </button>
        ))}
      </div>
      {msg && <p className="shop-msg">{msg}</p>}

      {tab === 'Our things' ? (
        <>
          <div className="small-actions">
            <button onClick={() => (onClose(), bus.emit('arrange'))}>Move furniture</button>
          </div>
          {stored.length === 0 ? (
            <p className="muted">Nothing put away. Everything you bought is out in the house.</p>
          ) : (
            <div className="shop-grid">
              {stored.map((h) => (
                <div className="shop-card" key={h.id}>
                  <ItemPicture item={h.item} />
                  <span className="shop-name">{CATALOGUE[h.item].name}</span>
                  <button className="primary" onClick={() => place(h.id)}>
                    Place
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="shop-grid">
          {SHOP_ITEMS.filter((i) => CATALOGUE[i].category === tab).map((item) => {
            const e = CATALOGUE[item];
            return (
              <div className="shop-card" key={item}>
                <ItemPicture item={item} />
                <span className="shop-name">{e.name}</span>
                <button className="primary" disabled={coins < e.price} onClick={() => buy(item)} title={coins < e.price ? 'Not enough coins yet' : undefined}>
                  {e.price} coins
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
