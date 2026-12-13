import { useEffect, useMemo, useRef } from 'react';
import { touch } from './Hud';
import { Modal } from './Modal';
import { gameStore } from '../store/store';
import { together } from '../net/together';
import { whereAmI } from '../game/events';
import { TILE } from '../config';
import {
  BENCHES,
  BRIDGE_X,
  buildIsland,
  COOP,
  FIELD,
  GARDEN,
  HOUSE,
  HOUSE_DOOR,
  LIBRARY,
  LIBRARY_DOOR,
  LOCKED_PLOTS,
  MAP_H,
  MAP_W,
  MIST_START,
  MIST_STEP,
  PICNIC,
  PLAZA,
  PLOTS,
  POND,
  SIGN,
  type Rect,
} from '../game/world/islandMap';

/** Pixels per island tile on the map. */
const S = 8;

const COLOR = {
  sea: '#3f8fb3',
  pond: '#5fb0cf',
  sand: '#ead9a2',
  grass: '#8db15d',
  grassLight: '#9dc066',
  path: '#d9b98a',
  bridge: '#a0703f',
  tree: '#4f7a45',
  bush: '#67835c',
  mist: 'rgba(235, 240, 248, 0.88)',
  outline: '#4a2f27',
};

/** Where someone is on the island map, in map pixels: inside a building puts them at its door. */
function spot(scene: string, x: number, y: number) {
  if (scene === 'house') return { x: (HOUSE_DOOR.x + 0.5) * S, y: (HOUSE_DOOR.y + 0.5) * S, inside: 'in our house' };
  if (scene === 'library') return { x: (LIBRARY_DOOR.x + 0.5) * S, y: (LIBRARY_DOOR.y + 0.5) * S, inside: 'in the library' };
  return { x: (x / TILE) * S, y: (y / TILE) * S - 2, inside: '' };
}

/** The whole island drawn from the same map data the game uses, so it always matches what is built. */
function drawIsland(ctx: CanvasRenderingContext2D) {
  const island = buildIsland();
  const mistEdge = MIST_START + gameStore.getState().mistSteps * MIST_STEP;
  ctx.fillStyle = COLOR.sea;
  ctx.fillRect(0, 0, MAP_W * S, MAP_H * S);
  island.cells.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c === 'w') {
        const inPond = Math.hypot((x + 0.5 - POND.cx) / POND.rx, (y + 0.5 - POND.cy) / POND.ry) < 1.3;
        if (!inPond) return;
        ctx.fillStyle = COLOR.pond;
      } else ctx.fillStyle = c === 's' ? COLOR.sand : c === 'p' ? COLOR.path : c === 'b' ? COLOR.bridge : (x + y) % 2 ? COLOR.grass : COLOR.grassLight;
      ctx.fillRect(x * S, y * S, S, S);
    }),
  );
  const rect = (r: Rect, fill: string, line = COLOR.outline) => {
    ctx.fillStyle = fill;
    ctx.fillRect(r.x * S, r.y * S, r.w * S, r.h * S);
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x * S + 1, r.y * S + 1, r.w * S - 2, r.h * S - 2);
  };
  const dot = (x: number, y: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc((x + 0.5) * S, (y + 0.5) * S, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // The garden: fence, plots, the vegetable field and the hen house.
  ctx.strokeStyle = '#8a5a3c';
  ctx.lineWidth = 2;
  ctx.strokeRect(GARDEN.x * S + 2, GARDEN.y * S + 2, GARDEN.w * S - 4, GARDEN.h * S - 4);
  for (const p of [...PLOTS, ...LOCKED_PLOTS]) rect({ x: p.x, y: p.y, w: 1, h: 1 }, '#9a6a45', '#6b4a35');
  rect(FIELD, '#b98a58', '#8a5a3c');
  rect({ x: COOP.x, y: COOP.y, w: 3, h: 3 }, '#c97a5a');
  // Trees and bushes.
  for (const t of island.trees) dot(t.x, t.y, S * 0.55, COLOR.tree);
  for (const b of island.bushes) dot(b.x, b.y, S * 0.4, COLOR.bush);
  // Buildings: roofs in the colours they have in the game.
  rect(HOUSE, '#a5634f');
  rect(LIBRARY, '#4f8f9a');
  rect(PLAZA, COLOR.path, COLOR.path);
  // The pond's benches, picnic and the bridge.
  for (const b of BENCHES) rect({ x: b.x, y: b.y, w: 2, h: 1 }, '#b07a4a');
  rect({ x: PICNIC.x, y: PICNIC.y, w: 2, h: 2 }, '#e5a3a8');
  rect({ x: SIGN.x, y: SIGN.y, w: 1, h: 1 }, '#c49a6c');
  // The mist, still hiding the east.
  ctx.fillStyle = COLOR.mist;
  island.cells.forEach((_, y) => {
    const from = mistEdge + island.mistWobble[y];
    ctx.fillRect(from * S, y * S, (MAP_W - from) * S, S);
  });

  // Labels.
  ctx.font = 'bold 13px "Pixelify Sans", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const label = (text: string, x: number, y: number) => {
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLOR.outline;
    ctx.strokeText(text, x * S, y * S);
    ctx.fillStyle = '#fff8e6';
    ctx.fillText(text, x * S, y * S);
  };
  label('Our house', HOUSE.x + HOUSE.w / 2, HOUSE.y + HOUSE.h / 2 + 0.5);
  label('Library', LIBRARY.x + LIBRARY.w / 2, LIBRARY.y + LIBRARY.h / 2 + 0.5);
  label('Garden', GARDEN.x + GARDEN.w / 2, GARDEN.y + GARDEN.h - 1.2);
  label('Pond', BRIDGE_X + 0.5, POND.cy - POND.ry - 1.2);
  label('Picnic', PICNIC.x + 1, PICNIC.y + 3.6);
  label('Mistwood', Math.min(mistEdge + 8, MAP_W - 8), MAP_H / 2);
  label('Main street', 50, 22.5);
}

export function MapPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const base = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = MAP_W * S;
    c.height = MAP_H * S;
    drawIsland(c.getContext('2d')!);
    return c;
  }, []);

  useEffect(() => {
    const draw = () => {
      const ctx = ref.current?.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(base, 0, 0);
      const marker = (p: { x: number; y: number }, fill: string, text: string) => {
        ctx.fillStyle = fill;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = 'bold 12px "Pixelify Sans", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = COLOR.outline;
        ctx.strokeText(text, p.x, p.y - 12);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, p.x, p.y - 12);
      };
      const partner = together.getState().partner;
      if (partner?.online && partner.pose) {
        const p = spot(partner.pose.scene, partner.pose.x, partner.pose.y);
        marker(p, '#ff7aa2', partner.name.split(' ')[0] + (p.inside ? ` (${p.inside})` : ''));
      }
      const me = spot(whereAmI.scene, whereAmI.x, whereAmI.y);
      marker(me, '#ffd36e', me.inside ? `You (${me.inside})` : 'You');
    };
    draw();
    const timer = setInterval(draw, 300);
    return () => clearInterval(timer);
  }, [base]);

  return (
    <Modal title="Island map" onClose={onClose} wide>
      <canvas ref={ref} className="island-map" width={MAP_W * S} height={MAP_H * S} aria-label="Map of the whole island" />
      <p className="muted map-key">
        <span className="map-dot you" /> You <span className="map-dot partner" /> Your partner (when online) · The mist clears as you focus. {touch ? '' : 'Press M to open or close the map.'}
      </p>
    </Modal>
  );
}
