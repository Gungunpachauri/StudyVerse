import type { SeatPose } from '../../logic/people';
import type { Spot } from './islandMap';

// The Study Garden (design board 10), built into the town's pond park west of the square, between the upper and
// middle streets: a rose arbour with a long table for six on the east by the arch, two picnic tables on the pond's
// north side, two little rugs on the west facing the water, two benches on the south bank facing it, a stump by the
// water, and two picnic rugs and two more picnic tables on the south lawn, all inside the garden's south path.
// Everything here is in town pixels (tiles are 16 px) unless named tiles.

/** The garden's ground in town tiles: from the west avenue's verge to the arch, upper street to middle street. */
export const GARDEN_AREA = { x: 8, y: 17, w: 21, h: 15 };
const A = { x: GARDEN_AREA.x * 16, y: GARDEN_AREA.y * 16, w: GARDEN_AREA.w * 16, h: GARDEN_AREA.h * 16 };
/** Whether a town point (px) is in the garden. */
export const inGardenPx = (x: number, y: number) => x >= A.x && x < A.x + A.w && y >= A.y && y < A.y + A.h;
/** Whether someone's pose puts them in the garden (it is part of the town, so their scene is the town's). */
export const peerInGarden = (pose: { scene: string; x: number; y: number } | null | undefined) => !!pose && pose.scene === 'island' && inGardenPx(pose.x, pose.y);

/** The garden's cross path (tile row): from the west avenue to the arch, between the pond and the south lawn. */
export const GARDEN_PATH_Y = 28;
/** The garden's middle lane (tiles): from the upper street down between the pond and the arbour, across the path, to
 *  the middle street. */
export const GARDEN_LANE = { x: 20, y: 17, w: 1, h: 15 };
/** The lane from the arbour's steps down to the cross path (tiles). */
export const ARBOUR_LANE = { x: 24, y: 25, w: 2, h: 3 };

/** The arbour's deck (px): planks under a rose trellis, the long table for six in the middle. */
export const DECK = { x: 344, y: 312, w: 112, h: 88 };
/** The long table's top-left (px): two tables end to end, three chairs behind it and three in front. */
export const ARBOUR_TABLE_AT = { x: 352, y: 340 };
/** The arbour's chairs, left to right (x of each chair's left edge). */
export const ARBOUR_CHAIRS = [360, 392, 424];
/** The picnic tables for two (top-left, px): two side by side on the pond's north side, and two on the south lawn
 *  between the pond and the path. A bench north and south of each, two people facing each other. */
export const PICNIC_TABLES: Spot[] = [
  { x: 166, y: 276 },
  { x: 254, y: 276 },
  { x: 240, y: 466 },
  { x: 368, y: 466 },
];
export const PICNIC_TABLE_SIZE = { w: 44, h: 34 };
/** Two simple benches on the pond's south bank, facing the water, two people on each (the middle of the bench, its
 *  sitters' feet, px). */
export const POND_BENCHES: Spot[] = [
  { x: 192, y: 428 },
  { x: 272, y: 428 },
];
/** Two little rugs for one, west of the pond between the trees, facing the water (top-left, px). */
export const LITTLE_RUGS: Spot[] = [
  { x: 132, y: 336 },
  { x: 132, y: 370 },
];
/** The stump under the arbour, west of its lane (its foot, px). */
export const STUMP = { x: 364, y: 424 };
/** The book crate under the arbour, east of its lane (top-left, px): the sounds and sky. */
export const CRATE = { x: 426, y: 402 };
/** Lamps either side of the middle lane, on the south lawn (feet, px). */
export const GARDEN_LAMPS: Spot[] = [
  { x: 304, y: 480 },
  { x: 352, y: 480 },
];
/** Two picnic rugs for two on the west of the south lawn (tiles, as PICNICS). */
export const GARDEN_RUGS: Spot[] = [
  { x: 9, y: 29 },
  { x: 12, y: 29 },
];
/** Seats on the picnic rugs (two each; the town's picnic code seats people on them). */
export const RUG_SEATS = GARDEN_RUGS.length * 2;
/** Whether someone sitting at (x, y) in town is on one of the garden's picnic rugs. */
export const onGardenRug = (x: number, y: number) => GARDEN_RUGS.some((r) => x >= r.x * 16 - 4 && x < r.x * 16 + 44 && y >= r.y * 16 - 4 && y < r.y * 16 + 40);
/** Blossom trees and green trees round the garden's edge (tiles). */
export const GARDEN_TREES: { x: number; y: number; blossom: boolean }[] = [
  { x: 8, y: 17, blossom: true },
  { x: 8, y: 26, blossom: true },
];

export type SeatGroup = 'arbour' | 'picnic1' | 'picnic2' | 'picnic3' | 'picnic4' | 'bench1' | 'bench2' | 'rug1' | 'rug2' | 'stump';
export interface GardenSeat {
  id: string;
  group: SeatGroup;
  /** Feet of the sitter (px). */
  x: number;
  y: number;
  pose: SeatPose;
  /** Where you stand to sit down and get up to, when it isn't just in front. */
  stand?: { x: number; y: number };
}
const T = ARBOUR_TABLE_AT;
/** Every garden seat: six at the arbour, two at each picnic table, two on each bench, two little rugs and the stump. */
export const GARDEN_SEATS: GardenSeat[] = [
  ...ARBOUR_CHAIRS.flatMap((cx, i): GardenSeat[] => [
    { id: `arbour-n${i}`, group: 'arbour', x: cx + 8, y: T.y + 6, pose: 'front', stand: { x: cx + 8, y: T.y - 15 } },
    { id: `arbour-s${i}`, group: 'arbour', x: cx + 8, y: T.y + 42, pose: 'desk', stand: { x: cx + 8, y: T.y + 52 } },
  ]),
  ...PICNIC_TABLES.flatMap((p, i): GardenSeat[] => {
    const group = `picnic${i + 1}` as SeatGroup;
    // Each bench is reached from its own side: the north bench from above, the south bench from below (for the tables
    // on the pond's north side, the strip of grass between the table and the water).
    const south = i < 2 ? p.y + 40 : p.y + 46;
    return [
      { id: `${group}-n`, group, x: p.x + 22, y: p.y + 16, pose: 'front', stand: { x: p.x + 22, y: p.y - 2 } },
      { id: `${group}-s`, group, x: p.x + 22, y: p.y + 36, pose: 'desk', stand: { x: p.x + 22, y: south } },
    ];
  }),
  ...POND_BENCHES.flatMap((b, i): GardenSeat[] =>
    [-7, 7].map((dx, k) => ({ id: `bench${i + 1}-${k}`, group: `bench${i + 1}` as SeatGroup, x: b.x + dx, y: b.y, pose: 'desk', stand: { x: b.x + dx, y: b.y + 12 } })),
  ),
  ...LITTLE_RUGS.map((r, i): GardenSeat => ({ id: `rug${i + 1}`, group: `rug${i + 1}` as SeatGroup, x: r.x + 11, y: r.y + 11, pose: 'chairR', stand: { x: r.x - 8, y: r.y + 11 } })),
  { id: 'stump', group: 'stump', x: STUMP.x, y: STUMP.y - 4, pose: 'front' },
];
export const GROUP_NAMES: Record<SeatGroup, string> = {
  arbour: 'Arbour table',
  picnic1: 'North table (west)',
  picnic2: 'North table (east)',
  picnic3: 'Lawn table (west)',
  picnic4: 'Lawn table (east)',
  bench1: 'Pond bench (west)',
  bench2: 'Pond bench (east)',
  rug1: 'Little rug by the blossom',
  rug2: 'Little rug by the pond',
  stump: 'Stump seat',
};
export const GROUP_SEATS = (g: SeatGroup) => GARDEN_SEATS.filter((s) => s.group === g).length;
/** The garden seat someone sitting at (x, y) in town is in, if any. */
export const gardenSeatAt = (x: number, y: number) => GARDEN_SEATS.find((s) => Math.abs(s.x - x) < 8 && Math.abs(s.y - y) < 8) ?? null;
