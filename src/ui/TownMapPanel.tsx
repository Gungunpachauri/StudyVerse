import { useEffect, useMemo, useState } from 'react';
import { GARDEN_AREA, peerInGarden } from '../game/world/gardenMap';
import { TOWN_DESKS } from '../game/world/townLibrary';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { TILE } from '../config';
import { bus, townPicture, whereAmI } from '../game/events';
import { groupNow, isCampfire, live } from '../net/townLive';
import { peers } from '../net/peers';
import { onIslet } from '../game/scenes/townShore';
import { myHousehold, town, type TownState } from '../net/town';
import { COTTAGE_STYLES } from '../game/art/generate';
import {
  buildTown,
  CAFE,
  CAFE_DOOR,
  HUB,
  HUB_DOOR,
  HUB_SEATS,
  GARDEN_GATE,
  CAMPFIRE_DOOR,
  ISLET,
  DOCK_X,
  MIST_ARCH_Y,
  MIST_X,
  WALK,
  WALK_PATH_Y,
  LOWER_Y,
  TERRACE,
  GARDEN_SEAT_COUNT,
  CAFE_SEATS,
  cottageStyle,
  FARM,
  FOUNTAIN,
  inTownPond,
  PARK,
  PIER_X,
  STALLS,
  TOWN_BENCHES,
  TOWN_H,
  TOWN_LIBRARY,
  TOWN_LIBRARY_DOOR,
  PICNICS,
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
    if (y < map.pier.deck) ctx.fillRect(PIER_X * S + 1, y * S, S - 2, S);
    else ctx.fillRect((PIER_X - 4) * S, y * S, 9 * S, S);
  }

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
  house(HUB, '#7a9e6a', '#d6e3c3');
  door(HUB_DOOR.x, HUB_DOOR.y);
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
  // Starwatch Hill (where the pen was) and the picnic.
  ctx.fillStyle = 'rgba(255,255,230,0.22)';
  ctx.beginPath();
  ctx.ellipse((FARM.x + FARM.w / 2) * S, (FARM.y + 2) * S, 5.5 * S, 2.9 * S, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e5a3a8';
  for (const pc of PICNICS) ctx.fillRect(pc.x * S, pc.y * S, (pc.seats === 2 ? 2 : pc.seats === 4 ? 3 : 4) * S, (pc.seats === 2 ? 1.4 : 2) * S);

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
  label('Inkwell Library', TOWN_LIBRARY.x + TOWN_LIBRARY.w / 2, TOWN_LIBRARY.y + 3);
  label('Honeypot Café', CAFE.x + CAFE.w / 2, CAFE.y + 2.5);
  label('Brightdesk Hall', HUB.x + HUB.w / 2, HUB.y + 2.5, 11);
  label('Square', FOUNTAIN.x + 1, FOUNTAIN.y + 3.4, 11);
  label('Park', PARK.x + PARK.w / 2, PARK.y + PARK.h - 1);
  label('Starwatch Hill', FARM.x + FARM.w / 2, FARM.y + 0.4, 11);
  label('Tidewatch Deck', PIER_X + 6, map.pier.y1 + 0.6, 11);
}

/** Small labels for the corners that are not places with a card: the allotments, campfire, dock and terrace (tiles). */
const CORNER_LABELS: [string, number, number][] = [
  ['Dock', DOCK_X + 1, LOWER_Y + 2.6],
  ['Blossom Walk', WALK.x + WALK.w / 2, WALK_PATH_Y + 0.6],
  ['Mistwood', MIST_X + 1, MIST_ARCH_Y - 1.5],
  ['Terrace', TERRACE.x + TERRACE.w / 2, TERRACE.y + 1],
];

/** The places the map lists, with the building each marker sits on. */
const PLACES = [
  { id: 'library', n: 1, name: 'Inkwell Library', door: TOWN_LIBRARY_DOOR, rect: TOWN_LIBRARY, seats: TOWN_DESKS.length },
  { id: 'hub', n: 2, name: 'Brightdesk Hall (study hub)', door: HUB_DOOR, rect: HUB, seats: HUB_SEATS },
  { id: 'cafe', n: 3, name: "Bea's Honeypot Café", door: CAFE_DOOR, rect: CAFE, seats: CAFE_SEATS },
  { id: 'garden', n: 4, name: 'Study Garden', door: GARDEN_GATE, rect: { x: GARDEN_AREA.x + 2, y: GARDEN_AREA.y + 2, w: 16, h: 9 }, seats: GARDEN_SEAT_COUNT },
] as const;
type PlaceId = (typeof PLACES)[number]['id'] | 'house';
interface Card {
  id: PlaceId;
  name: string;
  line: string;
  /** How full it is (0 to 1), or -1 for no bar. */
  fill: number;
  status: string;
  door: { x: number; y: number };
}

const hourText = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * The town map (design board 02): a picture of the town on the left with a numbered marker on each public place, your
 * "You" tag and a dashed line to the place you pick; the places on the right with who is there and how full they are.
 * Pick one and walk there.
 */
export function TownMapPanel({ onClose }: { onClose: () => void }) {
  const t = useStore(town);
  const list = useStore(peers, (s) => s.list);
  const groups = useStore(live, (s) => s.groups);
  const townName = t.info?.name ?? 'Town';
  const [pick, setPick] = useState<PlaceId>('library');
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, []);
  // The picture: the town scene's photo of itself, or (before it has one) the drawn plan.
  const fallback = useMemo(() => {
    if (townPicture.url) return null;
    const c = document.createElement('canvas');
    c.width = TOWN_W * S;
    c.height = TOWN_H * S;
    drawTown(c.getContext('2d')!, t);
    return c.toDataURL();
  }, [t]);
  const picture = townPicture.url ?? fallback ?? '';

  const W = TOWN_W * TILE;
  const H = TOWN_H * TILE;
  const now = Date.now();
  const mine = myHousehold(t);
  const homePlot = mine?.plot ? TOWN_PLOTS.find((p) => String(p.n) === mine.plot) : undefined;
  // The garden is part of the town: who is in it is who stands inside its ground.
  const at = (scene: string) => list.filter((p) => (scene === 'garden' ? peerInGarden(p.pose) : p.pose?.scene === scene));
  const studying = (ps: typeof list) => ps.filter((p) => (p.pose?.focus ?? 0) > now).length;

  // Where I am on the map: my feet outside, or the door of the building I'm in.
  const doorPx = (d: { x: number; y: number }) => ({ x: d.x * TILE + 8, y: (d.y + 1) * TILE + 4 });
  const inside = PLACES.find((pl) => pl.id === whereAmI.scene);
  const me = whereAmI.scene === 'island' ? { x: whereAmI.x, y: whereAmI.y } : inside ? doorPx(inside.door) : homePlot ? doorPx(homePlot.door) : null;

  const cards: Card[] = PLACES.map((pl) => {
    const here = at(pl.id);
    const st = studying(here);
    const next = pl.id === 'hub' ? groups.filter((g) => !isCampfire(g) && g.at > now - 60 * 60000).sort((a, b) => a.at - b.at)[0] : undefined;
    const line =
      pl.id === 'library'
        ? `${st ? `${st} studying` : here.length ? `${here.length} here` : 'Quiet now'} · ${Math.max(0, pl.seats - here.length)} seats free`
        : pl.id === 'hub'
          ? `${next ? (groupNow(next) ? `Group session on now` : `Group session at ${hourText(next.at)}`) : st ? `${st} studying` : here.length ? `${here.length} here` : 'Nobody yet'} · ${Math.max(0, pl.seats - here.length)} seats free`
          : pl.id === 'garden'
            ? `${st ? `${st} studying` : here.length ? `${here.length} here` : 'Quiet now'} · ${here.length >= pl.seats ? 'seats full: the grass is free' : `${pl.seats - here.length} seats free`} · outdoors`
            : `${here.length ? `${here.length} chatting` : 'Nobody yet'} · Bea is in`;
    return { id: pl.id as PlaceId, name: pl.name, line, fill: here.length / pl.seats, status: st ? 'focus' : here.length ? 'free' : 'quiet', door: pl.door };
  });
  if (homePlot && mine) {
    const home = list.filter((p) => mine.members.includes(p.uid) && p.pose?.scene === 'house');
    const who = home[0];
    const how = who ? ((who.pose?.focus ?? 0) > now ? 'studying' : (who.pose?.brk ?? 0) > now ? 'on a break' : 'home') : '';
    cards.push({
      id: 'house',
      name: 'Your house',
      line: who ? `${who.name.split(' ')[0]}${home.length > 1 ? ` and ${home.length - 1} more` : ''} ${how === 'home' ? 'is home' : `is home, ${how}`}` : 'Nobody home just now',
      fill: -1,
      status: 'home',
      door: homePlot.door,
    });
  }
  const chosen = cards.find((c) => c.id === pick) ?? cards[0];
  const isletTaken = list.some((p) => p.pose?.scene === 'island' && onIslet(p.pose.x, p.pose.y));
  const nextFire = groups.filter((g) => isCampfire(g) && g.at + g.min * 60000 > now).sort((a, b) => a.at - b.at)[0];
  const target = doorPx(chosen.door);
  const libStudying = studying(at('library'));
  const walk = () => {
    onClose();
    bus.emit('walk-to', chosen.door);
  };

  return (
    <Modal title={`Town map · ${townName}`} onClose={onClose} wide>
      <div className="tmap">
        <div className="tmap-pic" style={{ aspectRatio: `${W} / ${H}` }}>
          {picture && <img src={picture} alt={`Map of ${townName}`} />}
          <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            {me && <line x1={me.x} y1={me.y - 8} x2={target.x} y2={target.y} className="tmap-route" />}
            {PLACES.map((pl) => {
              const x = (pl.rect.x + pl.rect.w / 2) * TILE;
              const y = (pl.rect.y + pl.rect.h / 2) * TILE;
              return (
                <g key={pl.id} className={`tmap-num${pick === pl.id ? ' on' : ''}`} onClick={() => setPick(pl.id)}>
                  <rect x={x - 22} y={y - 22} width={44} height={44} />
                  <text x={x} y={y + 10}>
                    {pl.n}
                  </text>
                </g>
              );
            })}
            {libStudying > 0 && (
              <g className="tmap-badge">
                <rect x={(TOWN_LIBRARY.x + TOWN_LIBRARY.w / 2) * TILE - 80} y={TOWN_LIBRARY.y * TILE - 14} width={160} height={34} />
                <text x={(TOWN_LIBRARY.x + TOWN_LIBRARY.w / 2) * TILE} y={TOWN_LIBRARY.y * TILE + 11}>
                  {libStudying} studying
                </text>
              </g>
            )}
            {[...CORNER_LABELS, [nextFire ? `Campfire · ${groupNow(nextFire) ? 'on now' : hourText(nextFire.at)}` : 'Campfire', CAMPFIRE_DOOR.x + 0.5, CAMPFIRE_DOOR.y + 2.4] as [string, number, number], [isletTaken ? 'Islet · taken' : 'Islet', ISLET.cx, ISLET.cy + ISLET.ry + 0.9] as [string, number, number]].map(([name, x, y]) => (
              <g key={name} className="tmap-spot">
                <rect x={x * TILE - name.length * 7 - 8} y={y * TILE - 15} width={name.length * 14 + 16} height={26} rx={4} />
                <text x={x * TILE} y={y * TILE + 4}>
                  {name}
                </text>
              </g>
            ))}
            {homePlot && (
              <g className="tmap-tag">
                <rect x={(homePlot.house.x + 1) * TILE - 8} y={homePlot.house.y * TILE - 16} width={96} height={34} />
                <text x={(homePlot.house.x + 1) * TILE + 40} y={homePlot.house.y * TILE + 10}>
                  ⌂ Home
                </text>
              </g>
            )}
            {list
              .filter((p) => p.pose?.scene === 'island')
              .map((p) => (
                <g key={p.uid} className="tmap-peer">
                  <circle cx={p.pose!.x} cy={p.pose!.y - 8} r={10} />
                  <text x={p.pose!.x} y={p.pose!.y - 24}>
                    {p.name.split(' ')[0]}
                  </text>
                </g>
              ))}
            {me && (
              <g className="tmap-tag you">
                <rect x={me.x - 36} y={me.y - 62} width={72} height={34} />
                <text x={me.x} y={me.y - 36}>
                  You
                </text>
                <circle cx={me.x} cy={me.y - 8} r={10} />
              </g>
            )}
          </svg>
        </div>
        <div className="tmap-side">
          <p className="tmap-head">Places</p>
          {cards.map((c) => (
            <button key={c.id} className={`tmap-card${c.id === chosen.id ? ' on' : ''}`} aria-pressed={c.id === chosen.id} onClick={() => setPick(c.id)}>
              <span className={`tmap-dot st-${c.status}`} />
              <b>{c.name}</b>
              <small>{c.line}</small>
              {c.fill >= 0 && (
                <span className="bar">
                  <i style={{ width: `${Math.min(100, Math.max(4, c.fill * 100))}%` }} />
                </span>
              )}
            </button>
          ))}
          <div className="tmap-actions">
            <button className="primary" onClick={walk} disabled={whereAmI.scene === chosen.id || (chosen.id === 'house' && whereAmI.scene === 'house')}>
              Walk there
            </button>
            <button onClick={onClose}>
              Close <span className="key">M</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
