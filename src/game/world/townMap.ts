import { hash } from '../art/draw';
import { ARBOUR_LANE, GARDEN_AREA, GARDEN_LANE, GARDEN_PATH_Y, GARDEN_RUGS, GARDEN_TREES } from './gardenMap';
import { DECOR_FRAMES, GRASS_VARIANTS, PROP, TI } from '../art/generate';
import { inRect, type Rect, type Spot } from './islandMap';

// The town (invite-only towns, step 3): twelve house plots on two streets, a square with the library and the café,
// a park with a pond on the west side and a picnic meadow on the east. Tile units throughout.
//
//   upper street   ── plots 1-6 face it from the north
//   the square     ── park | library, café, fountain | meadow
//   middle street  ── the back gardens of plots 7-12
//   lower street   ── plots 7-12 face it from the north

export const TOWN_W = 74;
/** The main island's own height; the map runs on south over open sea to the Islet (board L). */
const ISLAND_H = 54;
export const TOWN_H = ISLAND_H + 10;

export const UPPER_Y = 15;
export const MIDDLE_Y = 32;
export const LOWER_Y = 45;
export const WEST_X = 6;
export const EAST_X = 66;

/** A plot: the ground it covers, and the cottage on it (7x6 tiles, door in the middle of its front). */
export interface TownPlot {
  n: number;
  area: Rect;
  house: Rect;
  door: Spot;
  /** The nameplate's right end: it stands left of the path to the door. */
  sign: Spot;
  /** The plot's street lamp, right of the path. */
  lamp: Spot;
}

/** Which cottage design stands on a plot; the lower row is shifted so no two plots one above the other match. */
export const cottageStyle = (n: number, styles: number) => (n - 1 + (n > 6 ? 3 : 0)) % styles;

const PLOT_W = 9;
const plotAt = (n: number, x: number, houseY: number, areaY: number, areaH: number): TownPlot => {
  const house = { x: x + 1, y: houseY, w: 7, h: 6 };
  const door = { x: house.x + 3, y: house.y + house.h - 1 };
  return { n, area: { x, y: areaY, w: PLOT_W, h: areaH }, house, door, sign: { x: door.x - 1, y: door.y + 1 }, lamp: { x: door.x + 2, y: door.y + 1 } };
};
export const TOWN_PLOTS: TownPlot[] = [
  ...Array.from({ length: 6 }, (_, i) => plotAt(i + 1, 10 + i * PLOT_W, 8, 7, UPPER_Y - 7)),
  ...Array.from({ length: 6 }, (_, i) => plotAt(i + 7, 10 + i * PLOT_W, 37, MIDDLE_Y + 2, LOWER_Y - MIDDLE_Y - 2)),
];

/** The square between the upper and the middle street. */
const SQUARE: Rect = { x: 29, y: 17, w: 26, h: 15 };
export const TOWN_LIBRARY: Rect = { x: 31, y: 18, w: 12, h: 8 };
export const TOWN_LIBRARY_DOOR: Spot = { x: TOWN_LIBRARY.x + 6, y: TOWN_LIBRARY.y + TOWN_LIBRARY.h - 1 };
export const CAFE: Rect = { x: 45, y: 20, w: 8, h: 6 };
export const CAFE_DOOR: Spot = { x: CAFE.x + 4, y: CAFE.y + CAFE.h - 1 };
/** The paved plaza in front of the library and the café, down to the middle street. */
export const PLAZA: Rect = { x: 30, y: 26, w: 24, h: MIDDLE_Y - 26 };
/** Top-left tile of the 2x2 fountain. */
export const FOUNTAIN: Spot = { x: 41, y: 28 };
export const NOTICEBOARD: Spot = { x: 34, y: 28 };

/** The park (west of the square): the Study Garden round its pond (see gardenMap). */
export const PARK: Rect = { x: 9, y: 18, w: 19, h: 13 };
export const TOWN_POND = { cx: 14.5, cy: 22.5, rx: 4.9, ry: 2.6 };
/** Benches are study seats. `sea`: on the shore walk, reached from the path behind and facing the sea. */
export const TOWN_BENCHES: (Spot & { sea?: boolean })[] = [
  // Two on the plaza, either side of the fountain.
  { x: 37, y: 29 },
  { x: 44, y: 29 },
  // Three on the shore walk (see WALK).
  { x: 13, y: 49, sea: true },
  { x: 21, y: 49, sea: true },
  { x: 29, y: 49, sea: true },
];
/** Market stalls on the plaza (tile under the stall's left post, bottom row): flowers, fruit, bread. */
export const STALLS: (Spot & { frame: number })[] = [
  { x: 31, y: 30, frame: 1 },
  { x: 47, y: 30, frame: 0 },
  { x: 51, y: 30, frame: 2 },
];
/** Flower planters either side of the library and café doors. */
export const PLANTERS: Spot[] = [
  { x: TOWN_LIBRARY_DOOR.x - 2, y: 26 },
  { x: TOWN_LIBRARY_DOOR.x + 2, y: 26 },
  { x: CAFE_DOOR.x - 2, y: 26 },
  { x: CAFE_DOOR.x + 2, y: 26 },
];
/** A small farm at the top of the meadow: hens, a cow and the coop. */
export const FARM: Rect = { x: 57, y: 18, w: 7, h: 4 };
/** The pier: from the lower street down to the shore and out over the water. */
export const PIER_X = 38;
/** The deck at the pier's end (tiles): seven wide, three deep, centred on the pier. */
export const PIER_DECK = { w: 9, h: 3 };
/** The meadow (east of the square) with a picnic blanket. */
export const MEADOW: Rect = { x: 56, y: 18, w: 9, h: 13 };
/** Picnic rugs (for two, four and six): two in the Study Garden. */
export const PICNICS: (Spot & { seats: 2 | 4 | 6 })[] = GARDEN_RUGS.map((r) => ({ ...r, seats: 2 as const }));
/** The Study Garden's gate: a rose arch between the square and the garden, where its south path begins. */
export const GARDEN_GATE: Spot = { x: 28, y: GARDEN_PATH_Y };
/** Seats in the Study Garden: twenty-one of its own and the two picnic rugs (two each). */
export const GARDEN_SEAT_COUNT = 25;
/** The shore walk on the south shore, west of the pier: a sand path (row WALK_PATH_Y) with flower beds along its north
 *  side, and tree, bed, bench, bed, tree along the sea side. Its name sign stands at the west end. */
export const WALK: Rect = { x: 8, y: LOWER_Y + 2, w: PIER_X - 8, h: 5 };
export const WALK_PATH_Y = LOWER_Y + 3;
export const WALK_TREES: Spot[] = [9, 17, 25, 33].map((x) => ({ x, y: WALK_PATH_Y + 1 }));
export const WALK_SIGN: Spot = { x: 9, y: LOWER_Y + 2 };
/** Into the mist: a lane north between plots 3 and 4 to a vine arch in the top tree line, with the mist past it. */
export const MIST_X = 36;
export const MIST_ARCH_Y = 6;
/** The Islet (board L): a little island for two south of the dock, with one blossom tree, a lamp and a blanket.
 *  You row out to it from the dock end; the boat lands at ISLET_LANDING. */
export const ISLET = { cx: 66.5, cy: 59.5, rx: 4.2, ry: 2.3 };
export const inIslet = (x: number, y: number) => ((x + 0.5 - ISLET.cx) / ISLET.rx) ** 2 + ((y + 0.5 - ISLET.cy) / ISLET.ry) ** 2 < 1;
export const ISLET_LANDING: Spot = { x: 62, y: 59 };
/** The Islet's little jetty, on its west side facing the dock (two planks over the water). */
export const ISLET_JETTY: Spot = { x: 60, y: 59 };
/** The Islet's shared timer (two seats), kept with the library tables' timers. */
export const ISLET_TABLE = 't8';
/** Kept clear on the south shore, east of the pier, for the campfire study events to come. */
export const CAMPFIRE_GROUND: Rect = { x: 42, y: LOWER_Y + 2, w: 11, h: 7 };
/** The shore bulges out under the circle (a little headland), so the clearing has grass all round it. */
export const inHeadland = (x: number, y: number) => ((x + 0.5 - 48) / 8.5) ** 2 + ((y + 0.5 - 50) / 4.6) ** 2 < 1;
/** The fire in its middle (px), and where the map's Walk there takes you (the street just above). */
export const CAMPFIRE_PX = { x: 47.5 * 16, y: (LOWER_Y + 6) * 16 };
export const CAMPFIRE_DOOR: Spot = { x: 47, y: LOWER_Y + 1 };
/** The boat dock east of the pier (two planks wide): where you row out to the Islet with someone. */
export const DOCK_X = 60;
/** A: the café terrace behind the café, off the upper street. */
export const TERRACE: Rect = { x: 44, y: 17, w: 10, h: 3 };
/** The Study Hub: a sage building in the meadow, below the farm. */
export const HUB: Rect = { x: 56, y: 23, w: 9, h: 6 };
export const HUB_DOOR: Spot = { x: HUB.x + 5, y: HUB.y + HUB.h - 1 };
/** Seats inside the Study Hub and the café (for the map's "seats free"). */
export const HUB_SEATS = 25;
export const CAFE_SEATS = 20;

/** Lamps on the square and at the street corners; every plot has its own lamp too (TownPlot.lamp). */
export const TOWN_LAMPS: Spot[] = [
  { x: 30, y: 27 },
  { x: 53, y: 27 },
  ...TOWN_PLOTS.map((p) => p.lamp),
  { x: WEST_X + 2, y: MIDDLE_Y - 1 },
  { x: EAST_X - 1, y: MIDDLE_Y - 1 },
  { x: 19, y: LOWER_Y + 2 },
  { x: 31, y: LOWER_Y + 2 },
];

/** Where you arrive when you have no house yet: the middle of the plaza. */
export const TOWN_SPAWN: Spot = { x: 38, y: 30 };

export const inTownPond = (x: number, y: number) => {
  const dx = (x + 0.5 - TOWN_POND.cx) / TOWN_POND.rx;
  const dy = (y + 0.5 - TOWN_POND.cy) / TOWN_POND.ry;
  const n = 0.06 * Math.sin(x * 1.7) + 0.05 * Math.cos(y * 2.1);
  return dx * dx + dy * dy + n < 1;
};

type Cell = 'g' | 'w' | 'p' | 'b';

export interface TownData {
  ground: number[][];
  trees: { x: number; y: number; fruit: boolean; blossom?: boolean }[];
  bushes: { x: number; y: number; berries: boolean }[];
  flowers: { x: number; y: number; frame: number }[];
  /** Water cells of the pond next to land (for lily pads and reeds). */
  pondEdge: Spot[];
  /** Mushrooms, rocks, stumps, logs, sunflowers and poplars (frames of the 'props' sheet). */
  props: { x: number; y: number; frame: number; solid: boolean }[];
  /** The pier's rows: y0 is its first plank over the water, deck the first row of the wide deck at its end, y1 its end. */
  pier: { y0: number; y1: number; deck: number };
  /** The fishing dock's rows over the water. */
  dock: { y0: number; y1: number };
  isLand(x: number, y: number): boolean;
  /** Streets, lanes and the plaza (for the map screen). */
  isPath(x: number, y: number): boolean;
}

export function buildTown(): TownData {
  let seed = 29;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // A squarish island: a superellipse with a little wobble on its shore.
  const cells: Cell[][] = [];
  for (let y = 0; y < TOWN_H; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < TOWN_W; x++) {
      const dx = (x + 0.5 - TOWN_W / 2) / (TOWN_W / 2 - 1.5);
      const dy = (y + 0.5 - ISLAND_H / 2) / (ISLAND_H / 2 - 1.5);
      const n = 0.03 * Math.sin(x * 0.9) + 0.03 * Math.cos(y * 1.3) + 0.02 * Math.sin((x + y) * 0.7);
      row.push(Math.pow(dx ** 8 + dy ** 8, 1 / 8) + n < 0.97 ? 'g' : 'w');
    }
    cells.push(row);
  }
  for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) if (inTownPond(x, y)) cells[y][x] = 'w';
  // The Islet off the dock: a little round island of its own.
  for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) if (inIslet(x, y)) cells[y][x] = 'g';
  for (const x of [ISLET_JETTY.x, ISLET_JETTY.x + 1]) if (cells[ISLET_JETTY.y]?.[x] === 'w') cells[ISLET_JETTY.y][x] = 'b';
  for (let y = 0; y < TOWN_H; y++) for (let x = 0; x < TOWN_W; x++) if (inHeadland(x, y)) cells[y][x] = 'g';

  const pathRect = (r: Rect) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (cells[y]?.[x] === 'g') cells[y][x] = 'p';
  };
  // Streets and avenues.
  for (const y of [UPPER_Y, MIDDLE_Y, LOWER_Y]) pathRect({ x: WEST_X, y, w: EAST_X - WEST_X + 2, h: 2 });
  pathRect({ x: WEST_X, y: UPPER_Y, w: 2, h: LOWER_Y - UPPER_Y + 2 });
  pathRect({ x: EAST_X, y: UPPER_Y, w: 2, h: LOWER_Y - UPPER_Y + 2 });
  // A path from each door to its street.
  for (const p of TOWN_PLOTS) pathRect({ x: p.door.x, y: p.door.y + 1, w: 1, h: (p.n <= 6 ? UPPER_Y : LOWER_Y) - p.door.y - 1 });
  // The square: the plaza, paths to both doors, and a lane up to the upper street on each side of the library.
  pathRect(PLAZA);
  pathRect({ x: TOWN_LIBRARY_DOOR.x, y: TOWN_LIBRARY_DOOR.y + 1, w: 1, h: 1 });
  pathRect({ x: CAFE_DOOR.x, y: CAFE_DOOR.y + 1, w: 1, h: 1 });
  pathRect({ x: HUB_DOOR.x, y: HUB_DOOR.y + 1, w: 1, h: MIDDLE_Y - HUB_DOOR.y - 1 });
  pathRect({ x: GARDEN_GATE.x, y: GARDEN_GATE.y, w: 1, h: 1 });
  pathRect({ x: TOWN_LIBRARY.x - 2, y: UPPER_Y + 2, w: 1, h: PLAZA.y - UPPER_Y - 2 });
  pathRect({ x: CAFE.x + CAFE.w + 1, y: UPPER_Y + 2, w: 1, h: PLAZA.y - UPPER_Y - 2 });
  // The Study Garden: its cross path from the west avenue to the arch, its middle lane between the streets, and the
  // lane up to the arbour's steps.
  pathRect({ x: WEST_X + 2, y: GARDEN_PATH_Y, w: PLAZA.x - WEST_X - 2, h: 1 });
  pathRect(GARDEN_LANE);
  pathRect(ARBOUR_LANE);
  // The lane down from the lower street to the campfire circle.
  pathRect({ x: 47, y: LOWER_Y + 2, w: 1, h: 2 });
  // The shore walk's path, and the lane north into the mist.
  pathRect({ x: WALK.x + 1, y: WALK_PATH_Y, w: WALK.w, h: 1 });
  pathRect({ x: MIST_X, y: MIST_ARCH_Y - 4, w: 2, h: UPPER_Y - MIST_ARCH_Y + 4 });
  // The pier: a path south from the lower street to the shore, then three planks wide over the water.
  let py = LOWER_Y + 2;
  while (cells[py]?.[PIER_X] === 'g' || cells[py]?.[PIER_X] === 'p') cells[py++][PIER_X] = 'p';
  const pier = { y0: py, y1: py, deck: py };
  for (let i = 0; i < 3 && cells[py]?.[PIER_X] === 'w'; i++) {
    for (const x of [PIER_X - 1, PIER_X, PIER_X + 1]) if (cells[py][x] === 'w') cells[py][x] = 'b';
    pier.y1 = py++;
  }
  // Then Tidewatch Deck: nine planks wide and three deep, with fishing loungers along its front edge.
  pier.deck = py;
  for (let i = 0; i < PIER_DECK.h && cells[py]; i++) {
    for (let x = PIER_X - (PIER_DECK.w >> 1); x <= PIER_X + (PIER_DECK.w >> 1); x++) if (cells[py][x] === 'w') cells[py][x] = 'b';
    pier.y1 = py++;
  }
  // The fishing dock: a lane down from the lower street, then two planks wide over the water.
  let dy = LOWER_Y + 2;
  while (cells[dy]?.[DOCK_X] === 'g') cells[dy++][DOCK_X] = 'p';
  const dock = { y0: dy, y1: dy };
  for (let i = 0; i < 4 && (cells[dy]?.[DOCK_X] === 'w' || cells[dy]?.[DOCK_X + 1] === 'w'); i++) {
    cells[dy][DOCK_X] = 'b';
    cells[dy][DOCK_X + 1] = 'b';
    dock.y1 = dy++;
  }

  const at = (x: number, y: number): Cell => (x < 0 || y < 0 || x >= TOWN_W || y >= TOWN_H ? 'w' : cells[y][x]);
  const mask = (x: number, y: number, same: (c: Cell) => boolean) =>
    (same(at(x, y - 1)) ? 1 : 0) | (same(at(x + 1, y)) ? 2 : 0) | (same(at(x, y + 1)) ? 4 : 0) | (same(at(x - 1, y)) ? 8 : 0);
  const ground: number[][] = cells.map((row, y) =>
    row.map((c, x) => {
      if (c === 'w') return TI.water;
      if (c === 'b') return TI.bridge;
      if (c === 'p') return TI.path + mask(x, y, (n) => n === 'p' || n === 'b');
      const m = mask(x, y, (n) => n !== 'w' && n !== 'b');
      if (m !== 15) return TI.land + m;
      const h = hash(x, y);
      return TI.grass + (h < 0.7 ? 0 : 1 + Math.floor(((h - 0.7) / 0.3) * (GRASS_VARIANTS - 1)));
    }),
  );

  const pondBox: Rect = {
    x: Math.floor(TOWN_POND.cx - TOWN_POND.rx) - 1,
    y: Math.floor(TOWN_POND.cy - TOWN_POND.ry) - 1,
    w: Math.ceil(TOWN_POND.rx * 2) + 3,
    h: Math.ceil(TOWN_POND.ry * 2) + 3,
  };
  // Nothing grows on plots, the square, the pond's shore, the benches or the picnic.
  const clear: Rect[] = [
    ...TOWN_PLOTS.map((p) => p.area),
    SQUARE,
    pondBox,
    // The garden has its own trees and flowers (gardenMap).
    GARDEN_AREA,
    { x: FARM.x - 1, y: FARM.y - 1, w: FARM.w + 2, h: FARM.h + 2 },
    { x: HUB.x - 1, y: HUB.y - 1, w: HUB.w + 2, h: HUB.h + 3 },
    { x: GARDEN_GATE.x - 2, y: GARDEN_GATE.y - 3, w: 5, h: 4 },
    { x: PIER_X - 2, y: LOWER_Y + 2, w: 5, h: TOWN_H },
    CAMPFIRE_GROUND,
    WALK,
    { x: Math.floor(ISLET.cx - ISLET.rx) - 1, y: Math.floor(ISLET.cy - ISLET.ry) - 1, w: Math.ceil(ISLET.rx * 2) + 3, h: Math.ceil(ISLET.ry * 2) + 3 },
    { x: MIST_X - 1, y: 0, w: 4, h: MIST_ARCH_Y + 2 },
    { x: DOCK_X - 2, y: LOWER_Y + 2, w: 6, h: TOWN_H },
  ];
  const props: TownData['props'] = [];
  const trees: TownData['trees'] = [];
  const bushes: TownData['bushes'] = [];
  const flowers: TownData['flowers'] = [];
  const nearPath = (x: number, y: number) => at(x, y - 1) === 'p' || at(x - 1, y) === 'p' || at(x + 1, y) === 'p' || at(x, y + 1) === 'p';
  for (let y = 1; y < TOWN_H - 1; y++)
    for (let x = 0; x < TOWN_W; x++) {
      if (cells[y][x] !== 'g' || clear.some((r) => inRect(x, y, r))) continue;
      if (nearPath(x, y) || at(x, y + 1) === 'w') continue;
      // Thick woods around the edge of the island, the park and meadow a little leafy, the rest open.
      const edge = x < WEST_X - 1 || x > EAST_X + 2 || y < 6 || y > LOWER_Y + 3;
      const leafy = inRect(x, y, PARK) || inRect(x, y, MEADOW);
      const chance = edge ? 0.28 : leafy ? 0.12 : 0.04;
      const r = rnd();
      if (r < chance) trees.push({ x, y, fruit: hash(x, y) > 0.75 });
      else if (r < chance + 0.03) bushes.push({ x, y, berries: hash(y, x) > 0.5 });
      else if (r < chance + 0.12) flowers.push({ x, y, frame: Math.floor(hash(x, y) * DECOR_FRAMES) });
      else if (r < chance + 0.15) {
        // Woods: mushrooms, stumps, logs and rocks. Open ground: rocks and sunflowers.
        const kinds = edge
          ? [PROP.mushrooms, PROP.mushroom, PROP.violet, PROP.violets, PROP.stump, PROP.stumpSmall, PROP.log, PROP.rock, PROP.pebble]
          : [PROP.sunflower, PROP.pebble, PROP.rock, PROP.mushroom, PROP.sunflower];
        const frame = kinds[Math.floor(hash(y * 7, x * 5) * kinds.length)];
        props.push({ x, y, frame, solid: frame === PROP.rock || frame === PROP.stump || frame === PROP.log });
      }
    }
  // Poplars line the two avenues, every three tiles.
  for (let y = UPPER_Y + 3; y < LOWER_Y - 1; y += 3)
    for (const x of [WEST_X - 1, EAST_X + 2])
      if (cells[y]?.[x] === 'g' && !trees.some((t) => t.x === x && Math.abs(t.y - y) < 2)) props.push({ x, y, frame: PROP.poplar, solid: true });
  // Flower beds either side of every front path, and along the plaza's edge.
  const bed = (x: number, y: number) => cells[y]?.[x] === 'g' && flowers.push({ x, y, frame: Math.floor(hash(x * 3, y) * DECOR_FRAMES) });
  for (const p of TOWN_PLOTS) {
    bed(p.house.x - 1, p.door.y);
    bed(p.house.x + p.house.w, p.door.y);
  }
  for (let x = PLAZA.x + 1; x < PLAZA.x + PLAZA.w - 1; x += 3) bed(x, PLAZA.y - 1);
  // The shore walk: beds along the north verge (gaps for the lamps and the sign), and on the sea side the rhythm of
  // tree, bed, bench, bed, tree, with green and blossom trees in turn.
  for (let x = WALK.x + 3; x < WALK.x + WALK.w; x += 2) if (!TOWN_LAMPS.some((l) => l.x === x && l.y === WALK.y)) bed(x, WALK.y);
  WALK_TREES.forEach((t, i) => trees.push({ ...t, fruit: false, blossom: i % 2 === 1 }));
  for (const t of GARDEN_TREES) trees.push({ x: t.x, y: t.y, fruit: false, blossom: t.blossom });
  for (const b of TOWN_BENCHES.filter((b) => b.sea)) for (const dx of [-2, -1, 2, 3]) bed(b.x + dx, b.y);

  const pondEdge: Spot[] = [];
  for (let y = 0; y < TOWN_H; y++)
    for (let x = 0; x < TOWN_W; x++)
      if (inTownPond(x, y) && [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => at(x + dx, y + dy) !== 'w')) pondEdge.push({ x, y });

  return { ground, trees, bushes, flowers, pondEdge, props, pier, dock, isLand: (x, y) => at(x, y) !== 'w', isPath: (x, y) => at(x, y) === 'p' };
}
