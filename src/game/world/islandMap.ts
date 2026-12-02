import { hash } from '../art/draw';
import { DECOR_FRAMES, GRASS_VARIANTS, TI } from '../art/generate';

// The island, generated from a fixed seed so it is the same for both players.
// Five areas: our house (north-west), the library (north, next door to the house), the garden (south-west),
// the pond (south-middle) and the Mistwood (east), where the marketplace will be.

export const MAP_W = 76;
export const MAP_H = 56;
/** First column of the Mistwood. Each cleared mist step reveals MIST_STEP more columns. */
export const MIST_START = 59;
export const MIST_STEP = 3;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Spot {
  x: number;
  y: number;
}

/** Main street: the east-west path that joins every area. */
export const STREET_Y = 21;

export const HOUSE: Rect = { x: 11, y: 6, w: 12, h: 8 };
export const HOUSE_DOOR: Spot = { x: 17, y: 13 };
export const LIBRARY: Rect = { x: 27, y: 6, w: 12, h: 8 };
export const LIBRARY_DOOR: Spot = { x: 33, y: 13 };
/** The square in front of the library. */
export const PLAZA: Rect = { x: 29, y: 15, w: 9, h: 3 };

/** The fenced garden, with a two-tile gate in the middle of its top side. */
export const GARDEN: Rect = { x: 6, y: 25, w: 19, h: 16 };
export const GARDEN_GATE = { x: 17, w: 2 };
/** Flower plots: the first three are planted with focus time, the rest open later. */
export const PLOTS: Spot[] = [
  { x: 8, y: 28 },
  { x: 10, y: 28 },
  { x: 12, y: 28 },
];
export const LOCKED_PLOTS: Spot[] = [
  { x: 8, y: 31 },
  { x: 10, y: 31 },
  { x: 12, y: 31 },
];
/** Vegetable field (tilled soil with crops). */
export const FIELD: Rect = { x: 19, y: 27, w: 5, h: 5 };
export const COOP: Spot = { x: 7, y: 33 };
/** Where the chickens and the cow wander. */
export const HEN_YARD: Rect = { x: 11, y: 34, w: 5, h: 5 };
export const PADDOCK: Rect = { x: 17, y: 34, w: 6, h: 5 };

/** The pond, with a bridge across it from north to south. */
export const POND = { cx: 38.5, cy: 38, rx: 8, ry: 5.2 };
export const BRIDGE_X = 38;
/** Benches on the south shore, facing the pond: sitting spots for two. */
export const BENCHES: Spot[] = [
  { x: 35, y: 45 },
  { x: 41, y: 45 },
];
export const PICNIC: Spot = { x: 45, y: 47 };
export const LAMPS: Spot[] = [
  { x: 13, y: 20 },
  { x: 21, y: 20 },
  { x: 28, y: 20 },
  { x: 38, y: 20 },
  { x: 46, y: 20 },
  { x: 53, y: 20 },
  { x: 36, y: 33 },
  { x: 41, y: 33 },
];
export const SIGN: Spot = { x: 57, y: 19 };
export const SPAWN = { x: 22 * 16 + 8, y: STREET_Y * 16 + 12 };

type Cell = 'g' | 's' | 'w' | 'p' | 'b';

export interface IslandData {
  cells: Cell[][];
  ground: number[][];
  trees: { x: number; y: number; fruit: boolean }[];
  bushes: { x: number; y: number; berries: boolean }[];
  flowers: { x: number; y: number; frame: number }[];
  /** Water cells of the pond (for lily pads and reeds). */
  pondEdge: Spot[];
  /** Per-row offset of the mist edge, so it is not a straight line. */
  mistWobble: number[];
  /** First and last row of the bridge. */
  bridge: { y0: number; y1: number };
  isLand(x: number, y: number): boolean;
}

export const inRect = (x: number, y: number, r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const grow = (r: Rect, n: number): Rect => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });

export const inPond = (x: number, y: number) => {
  const dx = (x + 0.5 - POND.cx) / POND.rx;
  const dy = (y + 0.5 - POND.cy) / POND.ry;
  const n = 0.06 * Math.sin(x * 1.7) + 0.05 * Math.cos(y * 2.1);
  return dx * dx + dy * dy + n < 1;
};

export function buildIsland(): IslandData {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // A rounded-square island (superellipse) with a wobbly coast.
  const cells: Cell[][] = [];
  for (let y = 0; y < MAP_H; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < MAP_W; x++) {
      const dx = (x + 0.5 - MAP_W / 2) / (MAP_W / 2 - 2);
      const dy = (y + 0.5 - MAP_H / 2) / (MAP_H / 2 - 2);
      const n = 0.05 * Math.sin(x * 0.9) + 0.05 * Math.cos(y * 1.3) + 0.04 * Math.sin((x + y) * 0.7);
      const r = Math.sqrt(dx ** 4 + dy ** 4) + n;
      row.push(r < 0.86 ? 'g' : r < 0.97 ? 's' : 'w');
    }
    cells.push(row);
  }

  // The pond, then the bridge across it.
  let y0 = MAP_H;
  let y1 = 0;
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++)
      if (inPond(x, y)) {
        cells[y][x] = 'w';
        if (x === BRIDGE_X) {
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
  for (let y = y0; y <= y1; y++) cells[y][BRIDGE_X] = 'b';

  const setPath = (x: number, y: number) => {
    if (cells[y]?.[x] === 'g' || cells[y]?.[x] === 's') cells[y][x] = 'p';
  };
  const pathRect = (r: Rect) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) setPath(x, y);
  };
  // Main street, 2 tiles wide.
  pathRect({ x: 5, y: STREET_Y, w: MAP_W - 10, h: 2 });
  // House: door down to the street, and on to the garden gate.
  pathRect({ x: HOUSE_DOOR.x, y: HOUSE.y + HOUSE.h, w: 1, h: STREET_Y - HOUSE.y - HOUSE.h });
  pathRect({ x: GARDEN_GATE.x, y: STREET_Y + 2, w: GARDEN_GATE.w, h: GARDEN.y - STREET_Y - 1 });
  // Library: door to the plaza to the street.
  pathRect({ x: LIBRARY_DOOR.x, y: LIBRARY.y + LIBRARY.h, w: 1, h: 1 });
  pathRect(PLAZA);
  pathRect({ x: LIBRARY_DOOR.x, y: PLAZA.y + PLAZA.h, w: 1, h: STREET_Y - PLAZA.y - PLAZA.h });
  // Pond: from the street to the bridge, and around the south shore to the benches.
  pathRect({ x: BRIDGE_X, y: STREET_Y + 2, w: 1, h: y0 - STREET_Y - 2 });
  pathRect({ x: BRIDGE_X, y: y1 + 1, w: 1, h: BENCHES[0].y - y1 + 1 });
  pathRect({ x: BENCHES[0].x - 1, y: BENCHES[0].y + 1, w: BENCHES[1].x - BENCHES[0].x + 4, h: 1 });
  // Inside the garden: a path from the gate, and the vegetable field.
  pathRect({ x: GARDEN_GATE.x, y: GARDEN.y, w: GARDEN_GATE.w, h: 9 });
  pathRect(FIELD);

  const at = (x: number, y: number): Cell => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? 'w' : cells[y][x]);
  // Neighbour mask: 1 up, 2 right, 4 down, 8 left.
  const mask = (x: number, y: number, same: (c: Cell) => boolean) =>
    (same(at(x, y - 1)) ? 1 : 0) | (same(at(x + 1, y)) ? 2 : 0) | (same(at(x, y + 1)) ? 4 : 0) | (same(at(x - 1, y)) ? 8 : 0);
  const water = (c: Cell) => c === 'w' || c === 'b';
  const ground: number[][] = cells.map((row, y) =>
    row.map((c, x) => {
      if (c === 'w') return TI.water;
      if (c === 'b') return TI.bridge;
      if (c === 'p') return TI.path + mask(x, y, (n) => n === 'p');
      const m = mask(x, y, (n) => !water(n));
      if (m !== 15) return TI.land + m;
      const h = hash(x, y);
      return TI.grass + (h < 0.7 ? 0 : 1 + Math.floor(((h - 0.7) / 0.3) * (GRASS_VARIANTS - 1)));
    }),
  );

  // Places that stay free of trees.
  const pondBox: Rect = { x: Math.floor(POND.cx - POND.rx) - 2, y: Math.floor(POND.cy - POND.ry) - 3, w: Math.ceil(POND.rx * 2) + 5, h: Math.ceil(POND.ry * 2) + 8 };
  const clear: Rect[] = [
    grow(HOUSE, 2),
    { x: HOUSE.x - 2, y: HOUSE.y + HOUSE.h, w: HOUSE.w + 4, h: STREET_Y - HOUSE.y - HOUSE.h },
    grow(LIBRARY, 2),
    { x: PLAZA.x - 2, y: PLAZA.y - 1, w: PLAZA.w + 4, h: STREET_Y - PLAZA.y + 1 },
    { x: 0, y: STREET_Y - 2, w: MAP_W, h: 5 },
    grow(GARDEN, 1),
    { x: GARDEN_GATE.x - 1, y: STREET_Y, w: GARDEN_GATE.w + 2, h: GARDEN.y - STREET_Y },
    pondBox,
    { x: BRIDGE_X - 2, y: STREET_Y, w: 5, h: pondBox.y - STREET_Y + 1 },
    { x: SIGN.x - 1, y: SIGN.y - 1, w: 3, h: 3 },
    { x: PICNIC.x - 2, y: PICNIC.y - 2, w: 6, h: 5 },
  ];
  const trees: IslandData['trees'] = [];
  const bushes: IslandData['bushes'] = [];
  const flowers: IslandData['flowers'] = [];
  for (let y = 1; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (cells[y][x] !== 'g' || clear.some((r) => inRect(x, y, r))) continue;
      // Tree tops are two tiles tall, so keep the row under a path clear too.
      if (cells[y - 1][x] === 'p' || at(x - 1, y) === 'p' || at(x + 1, y) === 'p' || water(at(x, y + 1))) continue;
      const chance = x >= MIST_START ? 0.3 : 0.055;
      const r = rnd();
      if (r < chance) trees.push({ x, y, fruit: hash(x, y) > 0.8 });
      else if (r < chance + 0.025) bushes.push({ x, y, berries: hash(y, x) > 0.5 });
      else if (r < chance + 0.1) flowers.push({ x, y, frame: Math.floor(hash(x, y) * DECOR_FRAMES) });
    }

  // Flower beds: along the house path, around the plaza and on the pond shore.
  const bed = (x: number, y: number) => cells[y]?.[x] === 'g' && flowers.push({ x, y, frame: Math.floor(hash(x * 3, y) * DECOR_FRAMES) });
  for (let y = HOUSE.y + HOUSE.h + 1; y < STREET_Y - 1; y++) {
    bed(HOUSE_DOOR.x - 2, y);
    bed(HOUSE_DOOR.x + 2, y);
  }
  for (let x = PLAZA.x; x < PLAZA.x + PLAZA.w; x += 2) bed(x, PLAZA.y + PLAZA.h);
  for (let x = pondBox.x + 1; x < pondBox.x + pondBox.w - 1; x += 3) bed(x, pondBox.y + 1);

  const pondEdge: Spot[] = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) if (cells[y][x] === 'w' && inPond(x, y) && [-1, 1].some((d) => !water(at(x + d, y)) || !water(at(x, y + d)))) pondEdge.push({ x, y });

  return {
    cells,
    ground,
    trees,
    bushes,
    flowers,
    pondEdge,
    mistWobble: Array.from({ length: MAP_H }, (_, y) => Math.floor(hash(3, y) * 3)),
    bridge: { y0, y1 },
    isLand: (x, y) => at(x, y) !== 'w',
  };
}
