import type { Piece } from './furniture';
import { ON_WALL, RUG } from './furniture';

// The town library: three kinds of seat, each with its own way of studying.
//   quiet  three single carrels with dividers and a lamp: your own timer, nobody beside you.
//   pair   two tables for two: the two desks share one timer, and hearts float while you both focus.
//   long   the long table for six on the red rug: the library's group table, one shared timer for everyone at it.
// Pixel positions inside the 'town-library-room' texture (TOWN_LIBRARY_ROOM, 23x14 tiles).

export type DeskKind = 'quiet' | 'pair' | 'long' | 'us';
/** How the sitter sits: facing the room behind a table, back to the room, or sideways on a chair. */
export type DeskPose = 'front' | 'desk' | 'chairR' | 'chairL';

export interface Desk {
  /** Centre of the seat. */
  x: number;
  /** The bottom edge of the desk or table the seat belongs to. */
  deskY: number;
  /** Right-hand desks of a pair are mirrored, so the two face each other a little (island desks). */
  flip: boolean;
  /** Which side of the seat Pip sits on (negative: left). */
  pip: number;
  /** Seats with the same table share one timer (quiet desks each have their own). */
  table: string;
  kind?: DeskKind;
  /** How you sit here (default 'front': behind the desk, facing the room). */
  pose?: DeskPose;
  /** Where the sitter's feet are, when not the default just behind the desk. */
  seatY?: number;
  /** Where you sit down from and get up to, when not the default just in front of the desk. */
  standAt?: number;
}

/** Where the sitter's feet are. */
export const chairY = (d: Desk) => d.seatY ?? d.deskY - 6;
/** Where you sit down from and get up to. */
export const standY = (d: Desk) => d.standAt ?? d.deskY + 14;
/** Whether seats at this table share a timer (everything but the quiet desks). */
export const sharedTable = (d: Desk) => d.kind !== 'quiet';

// The plan (design board B): quiet carrels down the west wall, the long table on its rug in the middle, the reading
// nook under the fireplace, the stacks in the south-west, the front desk by the door in the south-east, and a table for
// two either side of the runner. Quiet desks are LimeZu desks with their own lamp (you sit with your back to the room);
// the tables are bitglow dining tables (the long one is two pushed together, three seats a side).
const QUIET_X = 24;
const QUIET_Y = [62, 110, 158];
const LONG = { x: 176, y: 96 };
const LONG_SEATS = [0, 1, 2].map((i) => LONG.x + 16 + i * 32);
const PAIRS: [string, number][] = [['t1', 150], ['t2', 300]];
const PAIR_Y = 196;
/** The front desk, where the librarian stands. */
export const FRONT_DESK = { x: 384, y: 226, w: 64 };
/** The stacks: free-standing shelves in the south-west corner. */
export const STACKS = { x: 20, y: 226, w: 96 };

const quiet = QUIET_Y.map((y, i): Desk => ({ x: QUIET_X + 16, deskY: y + 21, flip: false, pip: 26, table: `q${i}`, kind: 'quiet', pose: 'desk', seatY: y + 29, standAt: y + 43 }));
const long = LONG_SEATS.flatMap((x, i): Desk[] => [
  { x, deskY: LONG.y + 32, flip: false, pip: i === 2 ? 18 : -18, table: 't0', kind: 'long', seatY: LONG.y + 16, standAt: LONG.y - 12 },
  { x, deskY: LONG.y + 32, flip: false, pip: i === 2 ? 18 : -18, table: 't0', kind: 'long', pose: 'desk', seatY: LONG.y + 42, standAt: LONG.y + 56 },
]);
const pairs = PAIRS.flatMap(([id, tx]): Desk[] => [
  { x: tx - 1, deskY: PAIR_Y + 32, flip: false, pip: -14, table: id, kind: 'pair', pose: 'chairR', seatY: PAIR_Y + 22, standAt: PAIR_Y + 38 },
  { x: tx + 49, deskY: PAIR_Y + 32, flip: true, pip: 14, table: id, kind: 'pair', pose: 'chairL', seatY: PAIR_Y + 22, standAt: PAIR_Y + 38 },
]);

/** Every seat in the library. */
export const TOWN_DESKS: Desk[] = [...quiet, ...pairs, ...long];
/** A seat's name, for the library card ("Carrel 2", "The long table"). */
export const deskName = (d: Desk) =>
  d.kind === 'quiet' ? `Carrel ${QUIET_Y.indexOf(d.seatY! - 29) + 1}` : d.kind === 'long' ? 'The long table' : d.kind === 'pair' ? `Table for two ${d.table === 't1' ? 'by the stacks' : 'by the desk'}` : 'Your desk';
/** Where a shared table's one tag floats (the long table and each table for two). */
export const TABLE_TAGS: Record<string, { x: number; y: number; name: string }> = {
  // Under the tables (top edge here), so the tag never covers the people sitting at the far side.
  t0: { x: LONG.x + 48, y: LONG.y + 62, name: 'Long table' },
  t1: { x: PAIRS[0][1] + 24, y: PAIR_Y + 40, name: 'Table for two' },
  t2: { x: PAIRS[1][1] + 24, y: PAIR_Y + 40, name: 'Table for two' },
};

/** The tables, their chairs and lamps: drawn by the library itself (not sat in through the furniture seats). */
export const TOWN_TABLE_ART: Piece[] = [
  ...QUIET_Y.flatMap((y): Piece[] => [
    { item: 'lzDesk', x: QUIET_X, y, depth: y + 21, block: [QUIET_X, y + 6, 32, 15] },
    { item: 'lzLamp', x: QUIET_X + 2, y: y - 8, depth: y + 21.5 },
    // The chair in front of the desk, drawn over whoever sits in it.
    { item: 'lzChairBack', x: QUIET_X + 10, y: y + 9, depth: y + 30 },
  ]),
  { item: 'table', x: LONG.x, y: LONG.y, depth: LONG.y + 32, block: [LONG.x, LONG.y + 8, 96, 18] },
  { item: 'table', x: LONG.x + 48, y: LONG.y, depth: LONG.y + 32 },
  { item: 'lzLamp', x: LONG.x + 26, y: LONG.y - 4, depth: LONG.y + 32.5 },
  { item: 'lzLamp', x: LONG.x + 58, y: LONG.y - 4, depth: LONG.y + 32.5 },
  ...LONG_SEATS.flatMap((x): Piece[] => [
    // Far side: a chair behind the sitter, facing the room. Near side: a chair seen from behind, over the sitter.
    { item: 'chairDown', x: x - 8, y: LONG.y - 12, depth: LONG.y + 15 },
    { item: 'lzChairBack', x: x - 6, y: LONG.y + 22, depth: LONG.y + 43 },
  ]),
  ...PAIRS.flatMap(([, tx]): Piece[] => [
    { item: 'table', x: tx, y: PAIR_Y, depth: PAIR_Y + 32, block: [tx, PAIR_Y + 8, 48, 18] },
    { item: 'lzLamp', x: tx + 18, y: PAIR_Y - 4, depth: PAIR_Y + 32.5 },
    { item: 'chairRight', x: tx - 14, y: PAIR_Y - 4, depth: PAIR_Y + 17 },
    { item: 'chairLeft', x: tx + 46, y: PAIR_Y - 4, depth: PAIR_Y + 17 },
  ]),
  // The front desk: two desks side by side, a lamp and a pile of returns.
  { item: 'lzDesk', x: FRONT_DESK.x, y: FRONT_DESK.y, depth: FRONT_DESK.y + 21, block: [FRONT_DESK.x, FRONT_DESK.y + 4, FRONT_DESK.w, 17] },
  { item: 'lzDesk', x: FRONT_DESK.x + 32, y: FRONT_DESK.y, depth: FRONT_DESK.y + 21 },
  { item: 'lzLamp', x: FRONT_DESK.x + 4, y: FRONT_DESK.y - 8, depth: FRONT_DESK.y + 21.5 },
  { item: 'bookPile', x: FRONT_DESK.x + 44, y: FRONT_DESK.y - 6, depth: FRONT_DESK.y + 21.5 },
];
/** Where the lamps glow. */
export const TOWN_LAMPS: [number, number][] = [
  ...QUIET_Y.map((y): [number, number] => [QUIET_X + 8, y - 2]),
  [LONG.x + 32, LONG.y + 2],
  [LONG.x + 64, LONG.y + 2],
  ...PAIRS.map(([, tx]): [number, number] => [tx + 24, PAIR_Y + 2]),
  [FRONT_DESK.x + 10, FRONT_DESK.y - 2],
];
/** Where the big rug lies, under the long table. */
export const LONG_RUG = { x: LONG.x - 28, y: LONG.y - 16 };

export const TOWN_LIBRARY_FURNITURE: Piece[] = [
  // The back wall: bookcases and a ladder, the grandfather clock, the window, the map, and the fireplace between more shelves.
  { item: 'bookcases', x: 16, y: 14, block: [16, 40, 96, 10] },
  { item: 'ladder', x: 100, y: 8, depth: 57 },
  { item: 'grandClock', x: 132, y: 2, block: [132, 44, 20, 8] },
  { item: 'worldMap', x: 276, y: 10, depth: ON_WALL },
  { item: 'libFireplace', x: 352, y: 0, block: [352, 40, 32, 12] },
  { item: 'bookcaseB', x: 400, y: 14, block: [400, 40, 64, 10] },
  { item: 'bookcaseC', x: 432, y: 14 },
  // The runner from the door.
  { item: 'rugRunner', x: 228, y: 216, depth: RUG },
  // The reading nook under the fireplace: two armchairs on an oval rug around a small table, a lamp and the globe.
  { item: 'rugOval', x: 336, y: 96, depth: RUG },
  { item: 'armchair', x: 334, y: 82, block: [336, 98, 28, 14] },
  { item: 'coffeeTable', x: 352, y: 112, block: [353, 120, 30, 6] },
  { item: 'armchair', x: 378, y: 82, block: [380, 98, 28, 14] },
  { item: 'readingLamp', x: 416, y: 92, block: [418, 116, 12, 6] },
  { item: 'lzGlobe', x: 440, y: 100, block: [440, 114, 13, 7] },
  // The stacks: free-standing shelves and a ladder.
  { item: 'bookcases2', x: STACKS.x, y: STACKS.y, block: [STACKS.x, STACKS.y + 24, STACKS.w, 10] },
  { item: 'ladder', x: STACKS.x + 98, y: STACKS.y - 12, depth: STACKS.y + 36 },
  { item: 'bushPlant', x: 444, y: 150, block: [445, 170, 16, 10] },
  { item: 'palm', x: 120, y: 120, block: [121, 144, 21, 6] },
];
