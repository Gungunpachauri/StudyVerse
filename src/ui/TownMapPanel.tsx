import { useEffect, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { TILE } from '../config';
import { whereAmI } from '../game/events';
import { peers } from '../net/peers';
import { myHousehold, town, type TownState } from '../net/town';
import { COTTAGE_STYLES } from '../game/art/generate';
import {
  buildTown,
  CAFE,
  CAFE_DOOR,
  cottageStyle,
  FARM,
  FOUNTAIN,
  inTownPond,
  MEADOW,
  PARK,
  PIER_X,
  STALLS,
  TOWN_BENCHES,
  TOWN_H,
  TOWN_LIBRARY,
  TOWN_LIBRARY_DOOR,
  TOWN_PICNIC,
  TOWN_PLOTS,
  TOWN_W,
} from '../game/world/townMap';
import type { Rect } from '../game/world/islandMap';

/** Pixels per town tile on the map. */
const S = 8;

const COLOR = {
  sea: '#5fb3c9',
  pond: '#7cc6d6',
  grass: '#a7cf6a',
  grassDark: '#98c25e',
  path: '#e8cfa0',
  plank: '#b07a4a',
  tree: '#5f8f4e',
  treeDark: '#3f6a3c',
  outline: '#4a2f27',
  cream: '#fff8e6',
};

/** The roof colour a cottage design has in the game (the pack's red-brown roof, hue-shifted). */
const roofColour = (style: number) => {
  const s = COTTAGE_STYLES[style];
  return `hsl(${(12 + (s.roofHue ?? 0)) % 360}, ${Math.round((s.roofSat ?? 0.9) * 50)}%, 50%)`;
};

/** The whole town drawn from the same map data the game uses, with every household's house in its own colours. */
function drawTown(ctx: CanvasRenderingContext2D, t: TownState) {
  const map = buildTown();
  ctx.fillStyle = COLOR.sea;
  ctx.fillRect(0, 0, TOWN_W * S, TOWN_H * S);
  // Ground: grass in a soft check, the pond, paths, the pier.
  for (let y = 0; y < TOWN_H; y++)
    for (let x = 0; x < TOWN_W; x++) {
      const land = map.isLand(x, y);
      const pond = inTownPond(x, y);
      if (!land && !pond) continue;
      ctx.fillStyle = pond ? COLOR.pond : (x + y) % 2 ? COLOR.grass : COLOR.grassDark;
      ctx.fillRect(x * S, y * S, S, S);
    }
  for (let y = 0; y < TOWN_H; y++)
    for (let x = 0; x < TOWN_W; x++)
      if (map.isPath(x, y)) {
        ctx.fillStyle = COLOR.path;
        ctx.fillRect(x * S, y * S, S, S);
      }
  for (let y = map.pier.y0; y <= map.pier.y1; y++) {
    ctx.fillStyle = COLOR.plank;
    ctx.fillRect(PIER_X * S + 1, y * S, S - 2, S);
  }

  const rect = (r: Rect, fill: string, line = COLOR.outline) => {
    ctx.fillStyle = fill;
    ctx.fillRect(r.x * S, r.y * S, r.w * S, r.h * S);
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x * S + 1, r.y * S + 1, r.w * S - 2, r.h * S - 2);
  };
  const dot = (x: number, y: number, r: number, fill: string, line?: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc((x + 0.5) * S, (y + 0.5) * S, r, 0, Math.PI * 2);
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  };

  for (const f of map.flowers) {
    ctx.fillStyle = ['#e58c9a', '#f3e48a', '#f7f3e3', '#c8a0e0'][f.frame % 4];
    ctx.fillRect(f.x * S + 3, f.y * S + 3, 2, 2);
  }
  for (const b of map.bushes) dot(b.x, b.y, S * 0.4, COLOR.tree, COLOR.treeDark);
  for (const p of map.props) if (p.frame === 10) dot(p.x, p.y - 0.3, S * 0.42, COLOR.tree, COLOR.treeDark);
  for (const tr of map.trees) dot(tr.x, tr.y - 0.3, S * 0.6, tr.fruit ? '#6f9a52' : COLOR.tree, COLOR.treeDark);

  // A small house: roof over walls, with a door.
  const house = (r: Rect, roof: string, wall = '#e9d6b0') => {
    const x = r.x * S;
    const y = r.y * S;
    const w = r.w * S;
    const h = r.h * S;
    ctx.fillStyle = COLOR.outline;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = roof;
    ctx.fillRect(x + 2, y + 2, w - 4, h * 0.55);
    ctx.fillStyle = wall;
    ctx.fillRect(x + 2, y + h * 0.55 + 2, w - 4, h * 0.45 - 4);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x + 2, y + 2, w - 4, 2);
  };
  const door = (dx: number, dy: number) => {
    ctx.fillStyle = COLOR.outline;
    ctx.fillRect(dx * S + 2, dy * S + 1, S - 4, S - 2);
  };

  // The plots: a cottage in its own colours for each household, a fenced lot for free ones.
  for (const p of TOWN_PLOTS) {
    const hh = t.plots[String(p.n)];
    if (hh) {
      house(p.house, roofColour(cottageStyle(p.n, COTTAGE_STYLES.length)));
      door(p.door.x, p.door.y);
    } else {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#8a5a3c';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.house.x * S + 2, (p.house.y + 1) * S + 2, p.house.w * S - 4, (p.house.h - 1) * S - 4);
      ctx.setLineDash([]);
    }
  }
  // The square.
  house(TOWN_LIBRARY, '#4f8f9a', '#c9c1b0');
  door(TOWN_LIBRARY_DOOR.x, TOWN_LIBRARY_DOOR.y);
  house(CAFE, '#d97f8a', '#f2d4c4');
  door(CAFE_DOOR.x, CAFE_DOOR.y);
  dot(FOUNTAIN.x + 0.5, FOUNTAIN.y + 0.5, S * 0.9, '#a9d6e5', COLOR.outline);
  for (const st of STALLS) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#fbf3df' : ['#d97f8a', '#7ba6b4', '#e0a656'][st.frame];
      ctx.fillRect(st.x * S + i * 4, (st.y - 1) * S + 4, 4, S + 4);
    }
  }
  for (const b of TOWN_BENCHES) {
    ctx.fillStyle = '#b07a4a';
    ctx.fillRect(b.x * S + 2, b.y * S + 2, 2 * S - 4, S - 4);
  }
  // The farm and the picnic.
  ctx.strokeStyle = '#8a5a3c';
  ctx.lineWidth = 2;
  ctx.strokeRect((FARM.x - 1) * S + 3, (FARM.y - 1) * S + 3, (FARM.w + 2) * S - 6, (FARM.h + 2) * S - 6);
  rect({ x: FARM.x, y: FARM.y, w: 2, h: 2 }, '#c97a5a');
  ctx.fillStyle = '#e5a3a8';
  ctx.fillRect(TOWN_PICNIC.x * S, TOWN_PICNIC.y * S, 2 * S, 2 * S);

  // Labels.
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const label = (text: string, x: number, y: number, size = 13) => {
    ctx.font = `bold ${size}px "Pixelify Sans", ui-monospace, monospace`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLOR.outline;
    ctx.strokeText(text, x * S, y * S);
    ctx.fillStyle = COLOR.cream;
    ctx.fillText(text, x * S, y * S);
  };
  const mine = myHousehold(t)?.plot;
  for (const p of TOWN_PLOTS) {
    const hhId = t.plots[String(p.n)];
    const name = hhId ? t.households[hhId]?.name ?? '' : `Plot ${p.n} (free)`;
    label(String(p.n) === mine ? `${name} (you)` : name, p.house.x + p.house.w / 2, p.house.y - 0.2, 11);
  }
  label('Library', TOWN_LIBRARY.x + TOWN_LIBRARY.w / 2, TOWN_LIBRARY.y + 3);
  label('Café', CAFE.x + CAFE.w / 2, CAFE.y + 2.5);
  label('Square', FOUNTAIN.x + 1, FOUNTAIN.y + 3.4, 11);
  label('Park', PARK.x + PARK.w / 2, PARK.y + PARK.h - 1);
  label('Farm', FARM.x + FARM.w / 2 + 1, FARM.y + FARM.h + 2.2, 11);
  label('Meadow', MEADOW.x + MEADOW.w / 2, MEADOW.y + MEADOW.h - 1, 11);
  label('Pier', PIER_X + 3, map.pier.y1 + 0.6, 11);
}

/** Where someone is on the town map, in map pixels: inside a building puts them at its door. */
function spot(scene: string, x: number, y: number, homeDoor: { x: number; y: number } | null) {
  if (scene === 'library') return { x: (TOWN_LIBRARY_DOOR.x + 0.5) * S, y: (TOWN_LIBRARY_DOOR.y + 0.5) * S, inside: 'in the library' };
  if (scene === 'cafe') return { x: (CAFE_DOOR.x + 0.5) * S, y: (CAFE_DOOR.y + 0.5) * S, inside: 'in the café' };
  if (scene === 'house') return homeDoor ? { x: (homeDoor.x + 0.5) * S, y: (homeDoor.y + 0.5) * S, inside: 'at home' } : null;
  return { x: (x / TILE) * S, y: (y / TILE) * S - 2, inside: '' };
}

export function TownMapPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const t = useStore(town);
  const townName = t.info?.name ?? 'Town';
  const base = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = TOWN_W * S;
    c.height = TOWN_H * S;
    drawTown(c.getContext('2d')!, t);
    return c;
  }, [t]);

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
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = 'bold 12px "Pixelify Sans", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = COLOR.outline;
        ctx.strokeText(text, p.x, p.y - 11);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, p.x, p.y - 11);
      };
      for (const peer of peers.getState().list) {
        if (!peer.pose) continue;
        const p = spot(peer.pose.scene, peer.pose.x, peer.pose.y, null);
        if (p) marker(p, '#ff7aa2', peer.name.split(' ')[0]);
      }
      const plot = myHousehold()?.plot;
      const home = plot ? (TOWN_PLOTS.find((p) => String(p.n) === plot)?.door ?? null) : null;
      const me = spot(whereAmI.scene, whereAmI.x, whereAmI.y, home);
      if (me) marker(me, '#ffd36e', me.inside ? `You (${me.inside})` : 'You');
    };
    draw();
    const timer = setInterval(draw, 300);
    return () => clearInterval(timer);
  }, [base]);

  return (
    <Modal title={`${townName} map`} onClose={onClose} wide>
      <canvas ref={ref} className="island-map" width={TOWN_W * S} height={TOWN_H * S} aria-label="Map of the whole town" />
      <p className="muted map-key">
        <span className="map-dot you" /> You <span className="map-dot partner" /> Neighbours you can see · Every house is drawn in its own colours. Press M to open or close the map.
      </p>
    </Modal>
  );
}
