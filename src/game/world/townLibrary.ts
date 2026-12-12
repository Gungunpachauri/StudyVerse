import { TILE } from '../../config';
import type { Piece } from './furniture';
import { ON_WALL, RUG } from './furniture';

// The town library (step 6): five tables of two desks. Everyone at a table can share one study timer.
// Pixel positions inside the 'town-library-room' texture (TOWN_LIBRARY_ROOM, 23x14 tiles).

export interface Desk {
  /** Centre of the desk and its chair. */
  x: number;
  /** The desk's bottom edge. */
  deskY: number;
  /** Right-hand desks are mirrored, so the two at a table face each other a little. */
  flip: boolean;
  /** Which side of the desk Pip sits on (negative: left). */
  pip: number;
  table: string;
}

const ROW_A = 5 * TILE + 10;
const ROW_B = ROW_A + 4 * TILE;
const table = (id: string, centre: number, deskY: number): Desk[] => [
  { x: centre - 24, deskY, flip: false, pip: -18, table: id },
  { x: centre + 24, deskY, flip: true, pip: 18, table: id },
];
export const TOWN_DESKS: Desk[] = [
  ...table('t0', 88, ROW_A),
  ...table('t1', 184, ROW_A),
  ...table('t2', 280, ROW_A),
  ...table('t3', 88, ROW_B),
  ...table('t4', 280, ROW_B),
];
/**
 * Desks face the room: the chair is behind the desk, so whoever sits there faces you and the desk hides their legs.
 * chairY is where the sitter's feet are; standY is in front of the desk, where you sit down from and get up to.
 */
export const chairY = (d: Desk) => d.deskY - 6;
export const standY = (d: Desk) => d.deskY + 14;

export const TOWN_LIBRARY_FURNITURE: Piece[] = [
  // Red-wood bookcases along the striped wall, a ladder, the grandfather clock and the map by the window.
  { item: 'redBookcase', x: 20, y: 6, block: [20, 44, 96, 10] },
  { item: 'redBookcase2', x: 52, y: 6 },
  { item: 'redBookcase', x: 84, y: 6 },
  { item: 'ladder', x: 104, y: 10, depth: 57 },
  { item: 'grandClock', x: 132, y: 4, block: [132, 46, 20, 8] },
  { item: 'worldMap', x: 206, y: 4, depth: ON_WALL },
  { item: 'redBookcase2', x: 252, y: 6, block: [252, 44, 96, 10] },
  { item: 'redBookcase', x: 284, y: 6 },
  { item: 'redBookcase2', x: 316, y: 6 },
  { item: 'bookPile', x: 236, y: 42, block: [236, 50, 16, 6] },
  // The red rug in the aisle between the rows of tables, and the runner to the door.
  { item: 'redRug', x: 148, y: 98, depth: RUG },
  { item: 'rugRunner', x: 164, y: 150, depth: RUG },
  // A reading corner by the door: blue armchairs, a lamp and a pile of books.
  { item: 'blueArmchair', x: 20, y: 176, block: [20, 192, 24, 10] },
  { item: 'blueArmchair', x: 46, y: 176, block: [46, 192, 24, 10] },
  { item: 'readingLamp', x: 72, y: 172, block: [74, 196, 12, 6] },
  { item: 'bookPile', x: 90, y: 188, block: [90, 196, 16, 6] },
  { item: 'plantTall', x: 140, y: 152, block: [141, 174, 14, 9] },
  { item: 'plantRound', x: 214, y: 154, block: [215, 176, 14, 9] },
  // The big globe and a plant in the other corner.
  { item: 'bigGlobe', x: 296, y: 160, block: [298, 184, 28, 10] },
  { item: 'bushPlant', x: 332, y: 176, block: [333, 196, 16, 11] },
];
