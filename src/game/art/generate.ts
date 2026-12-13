import Phaser from 'phaser';
import { addGardenArt } from './garden';
import { addCornerArt } from './corners';
import { pen, shade, SL, type Pen } from './draw';
import { drawOwnFurniture } from './ownFurniture';
import type { FlowerKind } from '../../store/types';
import { SHOP_ITEMS, type ShopItem } from '../../logic/home';

// Builds every texture the game uses from real art packs (see public/art/CREDITS.md).
// Scenes only know the texture keys and frame layouts exported here, so packs can be swapped later.
// Pieces no pack has (Pip, the desk, the bookshelf, the mist) are drawn in code with the Sprout Lands palette; the
// café and library furniture we drew ourselves lives in ownFurniture.ts.

const SOURCES = {
  grass: 'sprout/grass.png',
  dirt: 'sprout/tilled-dirt.png',
  water: 'sprout/water.png',
  house: 'sprout/wooden-house.png',
  fences: 'sprout/fences.png',
  biom: 'sprout/grass-biom.png',
  plants: 'sprout/plants.png',
  furniture: 'sprout/furniture.png',
  mwObjects: 'mystic/objects.png',
  slime: 'mystic/slime.png',
  rock: 'mystic/rock-in-water.png',
  bridge: 'sprout/wood-bridge.png',
  chicken: 'sprout/chicken.png',
  cow: 'sprout/cow.png',
  coop: 'sprout/chicken-house.png',
  alex: 'alex/outdoors.png',
  bgLiving: 'bitglow/living.png',
  bgKitchen: 'bitglow/kitchen.png',
  bgDecor: 'bitglow/decor.png',
  bgFloors: 'bitglow/floors.png',
  bgBeds: 'bitglow/beds.png',
  bgBedroom: 'bitglow/bedroom.png',
  bgWardrobes: 'bitglow/wardrobes.png',
  lzInteriors: 'limezu/interiors.png',
} as const;
/** A source sheet: a downloaded pack, or 'own' for the pieces drawn in code (drawOwnFurniture). */
type Src = keyof typeof SOURCES | 'own' | Tinted;

/** The living-room sheet recoloured, so the café and the Study Hub each get chairs, tables and sofas of their own
 *  (same shapes, so sitting lines up): hue (degrees), saturation (0-1) and how much lighter. */
const TINTS = {
  livingRose: [348, 0.42, 0.06],
  livingSun: [44, 0.72, 0.2],
  livingLilac: [268, 0.3, 0.14],
  livingPale: [34, 0.3, 0.26],
  livingSage: [105, 0.24, 0.1],
} as const;
type Tinted = keyof typeof TINTS;

function tinted(src: CanvasImageSource & { width: number; height: number }, [hue, sat, lift]: readonly [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const l0 = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    // Outlines and the darkest shadows stay as they are.
    if (l0 < 0.16) continue;
    const l = Math.min(0.92, l0 + lift * (1 - l0));
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
    const p = 2 * l - q;
    const h = hue / 360;
    const ch = (t: number) => {
      t = (t + 1) % 1;
      return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    };
    d[i] = Math.round(ch(h + 1 / 3) * 255);
    d[i + 1] = Math.round(ch(h) * 255);
    d[i + 2] = Math.round(ch(h - 1 / 3) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function preloadArt(scene: Phaser.Scene) {
  const base = import.meta.env.BASE_URL + 'art/';
  for (const [k, f] of Object.entries(SOURCES)) scene.load.image(`src:${k}`, base + f);
  // Ninja Adventure's emotes (CC0), one 14x13 frame each: shown over heads (see world/bubble.ts).
  scene.load.spritesheet('emotes', base + 'ninja/emotes.png', { frameWidth: 14, frameHeight: 13 });
}

let IMG = {} as Record<Src, CanvasImageSource>;


function blit(p: Pen, src: Src, sx: number, sy: number, w: number, h: number, dx: number, dy: number) {
  p.ctx.drawImage(IMG[src], sx, sy, w, h, dx, dy, w, h);
}
/** Copy one 16x16 cell (column, row) of a source sheet. */
const cell = (p: Pen, src: Src, col: number, row: number, dx: number, dy: number) => blit(p, src, col * 16, row * 16, 16, 16, dx, dy);

/** Draw a 1px outline around every solid pixel, staying inside each fw x fh frame. */
function outline(p: Pen, color: string, fw = p.canvas.width, fh = p.canvas.height) {
  const { width, height } = p.canvas;
  const img = p.ctx.getImageData(0, 0, width, height);
  const a = img.data;
  const solid = (x: number, y: number) => a[(y * width + x) * 4 + 3] > 160;
  const c = Phaser.Display.Color.HexStringToColor(color);
  const add: number[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (solid(x, y)) continue;
      const fx = Math.floor(x / fw) * fw;
      const fy = Math.floor(y / fh) * fh;
      const near =
        (x > fx && solid(x - 1, y)) || (x < fx + fw - 1 && solid(x + 1, y)) || (y > fy && solid(x, y - 1)) || (y < fy + fh - 1 && solid(x, y + 1));
      if (near) add.push((y * width + x) * 4);
    }
  for (const i of add) {
    a[i] = c.red;
    a[i + 1] = c.green;
    a[i + 2] = c.blue;
    a[i + 3] = 255;
  }
  p.ctx.putImageData(img, 0, 0);
}

/** Rotate the hue of every pixel (degrees), optionally scaling saturation and brightness. */
function shiftHue(p: Pen, deg: number, sat = 1, val = 1, x = 0, y = 0, w = p.canvas.width, h = p.canvas.height) {
  const img = p.ctx.getImageData(x, y, w, h);
  const a = img.data;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] === 0) continue;
    const hsv = Phaser.Display.Color.RGBToHSV(a[i], a[i + 1], a[i + 2]);
    const out = Phaser.Display.Color.HSVToRGB((hsv.h + deg / 360 + 1) % 1, Math.min(1, hsv.s * sat), Math.min(1, hsv.v * val)) as { r: number; g: number; b: number };
    a[i] = out.r;
    a[i + 1] = out.g;
    a[i + 2] = out.b;
  }
  p.ctx.putImageData(img, x, y);
}

function addSheet(scene: Phaser.Scene, key: string, p: Pen, fw: number, fh: number) {
  const tex = scene.textures.addCanvas(key, p.canvas);
  if (!tex) return;
  const cols = Math.floor(p.canvas.width / fw);
  const rows = Math.floor(p.canvas.height / fh);
  for (let i = 0; i < cols * rows; i++) tex.add(i, 0, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
}

// ---------------- tiles ----------------

/** Tile indexes in the 'tiles' tileset. */
export const TI = {
  grass: 0, // 0..3 inner grass variants
  water: 4, // transparent: the animated water shows through; it is the only blocking ground tile
  land: 5, // 5..20, + mask of land neighbours (1 up, 2 right, 4 down, 8 left): grass edges over water
  path: 21, // 21..36, + mask of path neighbours
  fogFull: 37,
  fogEdge: 38,
  fogFade: 39,
  bridge: 40, // transparent like water, but walkable: the bridge image is drawn over it
} as const;
export const GRASS_VARIANTS = 4;
const TILE_COUNT = 41;
const TILE_COLS = 8;

/** Sprout Lands autotile sheets: cell for each mask of same-type neighbours. */
const EDGE: [number, number][] = [
  [3, 3], [3, 2], [0, 3], [0, 2], [3, 0], [3, 1], [0, 0], [0, 1],
  [2, 3], [2, 2], [1, 3], [1, 2], [2, 0], [2, 1], [1, 0], [1, 1],
];
const GRASS_INNER: [number, number][] = [[1, 1], [0, 5], [1, 5], [2, 5]];

function drawTiles(): Pen {
  const p = pen(TILE_COLS * 16, Math.ceil(TILE_COUNT / TILE_COLS) * 16);
  const at = (i: number) => [(i % TILE_COLS) * 16, Math.floor(i / TILE_COLS) * 16] as const;
  GRASS_INNER.forEach(([c, r], v) => cell(p, 'grass', c, r, ...at(TI.grass + v)));
  for (let m = 0; m < 16; m++) {
    const [c, r] = EDGE[m];
    cell(p, 'grass', c, r, ...at(TI.land + m));
    cell(p, 'grass', 1, 1, ...at(TI.path + m));
    cell(p, 'dirt', c, r, ...at(TI.path + m));
  }
  const fog = (i: number, alphas: number[]) => {
    const [x, y] = at(i);
    alphas.forEach((a, s) => p.R(x + s * 4, y, 4, 16, `rgba(226,232,240,${a})`));
  };
  fog(TI.fogFull, [0.95, 0.95, 0.95, 0.95]);
  fog(TI.fogEdge, [0.45, 0.6, 0.75, 0.88]);
  fog(TI.fogFade, [0.04, 0.1, 0.18, 0.3]);
  return p;
}

function drawWater(): Pen {
  const p = pen(64, 16);
  blit(p, 'water', 0, 0, 64, 16, 0, 0);
  return p;
}

// ---------------- characters ----------------

// Player characters come from src/game/art/people.ts (LimeZu's modern characters); Pip and the Mossling are built here.

const PIP = { w: 20, h: 18, perTier: 5 };

function drawPipFrame(p: Pen, ox: number, frame: number, tier: number) {
  const { R } = p;
  const walk = frame === 2 || frame === 3;
  const bob = frame === 1 || frame === 3 ? 1 : 0;
  const sit = frame === 4;
  p.at(ox + 10, 16 - bob, () => {
    R(-8, sit ? -6 : -8, 3, 4, SL.tan);
    R(-9, sit ? -7 : -9, 2, 2, SL.cream);
    R(-5, -6, 9, 5, SL.tan);
    R(-4, -6, 8, 1, '#eeba77');
    R(-3, -3, 5, 2, SL.cream);
    if (!sit) {
      R(-4 + (walk && frame === 2 ? 1 : 0), -1, 2, 1, SL.tanDark);
      R(2 - (walk && frame === 3 ? 1 : 0), -1, 2, 1, SL.tanDark);
    } else {
      R(1, -1, 3, 1, SL.tanDark);
    }
    R(1, -10, 6, 6, SL.tan);
    R(2, -10, 4, 1, '#eeba77');
    R(5, -7, 3, 2, SL.cream);
    R(7, -7, 1, 1, SL.ink);
    R(1, -12, 2, 2, SL.tan);
    R(5, -12, 2, 2, SL.tan);
    R(1, -11, 1, 1, SL.pink);
    R(6, -11, 1, 1, SL.pink);
    R(4, -9, 1, 2, SL.ink);
    R(2, -6, 1, 1, SL.pink);
    if (tier >= 1) R(0, -5, 5, 2, SL.blue);
    if (tier >= 2) {
      R(3, -14, 1, 2, SL.leaf);
      R(4, -15, 2, 1, SL.leafLight);
    }
  });
}

function drawPip(): Pen {
  const p = pen(PIP.w * PIP.perTier * 3, PIP.h);
  for (let tier = 0; tier < 3; tier++) for (let f = 0; f < PIP.perTier; f++) drawPipFrame(p, (tier * PIP.perTier + f) * PIP.w, f, tier);
  outline(p, SL.ink, PIP.w, PIP.h);
  return p;
}

/** The Mossling: the Mystic Woods slime, tinted green. Frames are cropped so its feet touch the bottom. */
function drawMoss(): { p: Pen; w: number; h: number } {
  // Idle frames are the first 4 cells of row 0 (32x32 cells); the slime sits around x 8..24, y 13..25.
  const box = { x: 7, y: 11, w: 18, h: 15 };
  const p = pen(box.w * 4, box.h);
  for (let i = 0; i < 4; i++) blit(p, 'slime', i * 32 + box.x, box.y, box.w, box.h, i * box.w, 0);
  shiftHue(p, -95, 1.05);
  return { p, w: box.w, h: box.h };
}

// ---------------- buildings ----------------

/** Height of a roof with `extra` added shingle bands (each band is two shingle rows, 12px, above and below the ridge). */
const roofHeight = (extra = 0) => 62 + 24 * extra;

/**
 * Roof from the Sprout Lands house sheet, stretched to any width by repeating its middle shingles,
 * and to any height by repeating two shingle rows above and below the ridge.
 */
function drawRoof(p: Pen, x: number, y: number, w: number, extra = 0) {
  const SX = 75;
  // Source rows: [start, height] in the sheet, drawn top to bottom.
  const rows: [number, number][] = [[9, 20]];
  for (let i = 0; i < extra; i++) rows.push([17, 12]);
  rows.push([29, 30]);
  for (let i = 0; i < extra; i++) rows.push([47, 12]);
  rows.push([59, 12]);
  let dy = y;
  for (const [sy, h] of rows) {
    blit(p, 'house', SX, sy, 5, h, x, dy);
    let dx = x + 5;
    const end = x + w - 7;
    while (dx < end) {
      const seg = Math.min(15, end - dx);
      blit(p, 'house', SX + 5, sy, seg, h, dx, dy);
      dx += seg;
    }
    blit(p, 'house', SX + 20, sy, 7, h, end, dy);
    dy += h;
  }
  return dy - y;
}
function drawWall(p: Pen, x: number, y: number, w: number, h: number) {
  const { R } = p;
  R(x, y, w, h, SL.outline);
  R(x + 1, y, w - 2, h - 1, SL.woodMid);
  R(x + 1, y, w - 2, 1, SL.woodLight);
  for (let r = 3; r < h - 1; r += 4) R(x + 1, y + r, w - 2, 1, SL.woodDark);
}

function drawWindow(p: Pen, x: number, y: number, lit: boolean) {
  const { R } = p;
  R(x, y, 12, 10, SL.outline);
  R(x + 1, y + 1, 10, 8, lit ? SL.lit : SL.sky);
  if (!lit) R(x + 2, y + 2, 3, 1, '#d6f1cd');
  R(x + 6, y + 1, 1, 8, SL.outline);
  R(x + 1, y + 5, 10, 1, SL.outline);
  R(x - 1, y + 9, 14, 2, SL.outline);
  R(x, y + 9, 12, 1, SL.woodLight);
}

function drawDoor(p: Pen, x: number, y: number) {
  blit(p, 'house', 50, 18, 12, 14, x, y);
}

function drawChimney(p: Pen, x: number, y: number) {
  blit(p, 'house', 3, 64, 10, 9, x, y);
}

export type WallKind = 'logs' | 'planks' | 'plaster' | 'stone';

export interface BuildingSpec {
  tiles: number;
  wallH: number;
  /** Door centre, in pixels from the wall's left edge. */
  door: number;
  /** Window centres [x from the wall's left edge, y from the wall's top]. Windows are 12x10 (arched ones 12x16). */
  windows: [number, number][];
  roofHue?: number;
  /** Roof colour saturation (1 = as the hue shift gives it). */
  roofSat?: number;
  /** Chimney on the roof: true or 'right' on the right, 'left' on the left. */
  chimney?: boolean | 'left' | 'right';
  book?: boolean;
  /** A steaming cup over the door (the café). */
  cup?: boolean;
  /** Flower boxes under the windows of this row (y from the wall's top). */
  flowerRow?: number;
  /** Extra shingle bands for a taller roof. */
  roofExtra?: number;
  /** What the front wall is made of (logs by default); planks take wallColor. */
  wall?: WallKind;
  wallColor?: string;
  doorColor?: string;
  /** Coloured shutters beside every window. */
  shutters?: string;
  /** Arched (taller) windows. */
  arched?: boolean;
  /** A little roof over the door on two posts. */
  porch?: string;
  /** A window in the roof, with its own little roof. */
  dormer?: boolean;
  /** Striped awnings over the windows and the door: [stripe colour, second colour]. */
  awning?: [string, string];
  /** Stone columns either side of the door, and steps (the library). */
  columns?: boolean;
  /** A round clock in the middle of the roof. */
  clock?: boolean;
  /** A hanging sign beside the door: a small picture drawn by kind. */
  sign?: 'cup' | 'book';
}

/** Our house: two floors, five windows upstairs, four by the door with flower boxes, a chimney. */
export const HOUSE_ART: BuildingSpec = {
  tiles: 12,
  wallH: 58,
  door: 96,
  windows: [[20, 15], [58, 15], [96, 15], [134, 15], [172, 15], [24, 39], [56, 39], [136, 39], [168, 39]],
  chimney: true,
  flowerRow: 39,
  roofExtra: 1,
};
/** The library: a stone hall with tall arched windows, columns and steps at the door, a clock in the roof. */
const LIBRARY_OWN: BuildingSpec = {
  tiles: 12,
  wallH: 50,
  door: 96,
  windows: [[16, 22], [40, 22], [64, 22], [128, 22], [152, 22], [176, 22]],
  roofHue: 165,
  wall: 'stone',
  arched: true,
  columns: true,
  clock: true,
  book: true,
  doorColor: '#6b8f9c',
  roofExtra: 1,
};
/** A town cottage: one floor, two windows with flower boxes, a chimney. The town draws COTTAGE_STYLES; this is the shared size. */
export const COTTAGE_ART: BuildingSpec = {
  tiles: 7,
  wallH: 40,
  door: 56,
  windows: [[20, 16], [92, 16]],
  chimney: true,
  flowerRow: 16,
};
/**
 * The town's cottages: all the same size (7x6 tiles, door in the middle) so any plot fits any of them, but each its own
 * design: walls, roof colour, windows, porch, shutters, dormer, chimney side.
 */
const COTTAGE_OWN: BuildingSpec[] = [
  // Log cabin with a red roof and flower boxes: the original cottage.
  { ...COTTAGE_ART, roofHue: 0, chimney: 'right' },
  // Sky-blue painted boards, white shutters, a porch.
  { ...COTTAGE_ART, roofHue: 200, wall: 'planks', wallColor: '#9cc7d6', shutters: '#f3f2c0', porch: '#7ba6b4', chimney: 'left', flowerRow: undefined, doorColor: '#5c7f8f' },
  // Cream plaster and dark beams (half-timbered), three windows, a dormer.
  { ...COTTAGE_ART, roofHue: 290, wall: 'plaster', windows: [[16, 16], [36, 16], [96, 16]], dormer: true, chimney: false, flowerRow: 16 },
  // Stone cottage with a golden roof, arched windows, green door.
  { ...COTTAGE_ART, roofHue: 180, roofSat: 0.35, wall: 'stone', arched: true, windows: [[22, 20], [90, 20]], doorColor: '#6f9a5c', chimney: 'right', flowerRow: undefined },
  // Mint boards, rose shutters, a dormer and a porch.
  { ...COTTAGE_ART, roofHue: 240, roofSat: 0.7, wall: 'planks', wallColor: '#b5dcb0', shutters: '#d99a9a', porch: '#bd757e', dormer: true, chimney: false, flowerRow: undefined },
  // Pink boards, green roof, flower boxes, chimney on the left.
  { ...COTTAGE_ART, roofHue: 110, wall: 'planks', wallColor: '#ecc0bd', doorColor: '#90625d', chimney: 'left' },
];
/** The town café: pink boards, striped awnings over the windows and door, a cup sign. */
const CAFE_OWN: BuildingSpec = {
  tiles: 8,
  wallH: 44,
  door: 72,
  windows: [[18, 24], [44, 24], [112, 24]],
  roofHue: 320,
  wall: 'planks',
  wallColor: '#f2d4c4',
  awning: ['#d97f8a', '#fbf3df'],
  doorColor: '#bd757e',
  sign: 'cup',
  flowerRow: 24,
};

// The Study Hub (one style for both art sets): sage plaster, a green awning, a book over the door.
export const HUB_ART: BuildingSpec = {
  tiles: 9,
  wallH: 44,
  door: 88,
  windows: [[16, 24], [44, 24], [112, 24]],
  roofHue: 110,
  wall: 'planks',
  wallColor: '#d6e3c3',
  awning: ['#7a9e6a', '#fbf3df'],
  doorColor: '#5f7f55',
  sign: 'book',
  flowerRow: 24,
};

// Today's buildings (the default): log walls from the Sprout Lands house, the cottages differ only by roof colour.
const LIBRARY_CLASSIC: BuildingSpec = {
  tiles: 12,
  wallH: 50,
  door: 96,
  windows: [[18, 13], [48, 13], [144, 13], [174, 13], [18, 33], [48, 33], [144, 33], [174, 33]],
  roofHue: 165,
  book: true,
  roofExtra: 1,
};
const COTTAGE_CLASSIC_HUES = [0, 200, 290, 60, 240, 110];
const CAFE_CLASSIC: BuildingSpec = {
  tiles: 8,
  wallH: 44,
  door: 72,
  windows: [[22, 18], [106, 18]],
  roofHue: 320,
  cup: true,
  flowerRow: 18,
};

/**
 * Our own buildings (COTTAGE_OWN, LIBRARY_OWN, CAFE_OWN) on every device; `?art=classic` in the address (remembered on
 * this device; `?art=own` switches back) draws the older ones. Read once at load: textures are built at boot.
 */
const OWN_ART = (() => {
  if (typeof window === 'undefined') return false;
  const asked = new URLSearchParams(window.location.search).get('art');
  if (asked === 'own' || asked === 'classic') localStorage.setItem('studyverse-art', asked);
  return localStorage.getItem('studyverse-art') !== 'classic';
})();
export const LIBRARY_ART: BuildingSpec = OWN_ART ? LIBRARY_OWN : LIBRARY_CLASSIC;
export const CAFE_ART: BuildingSpec = OWN_ART ? CAFE_OWN : CAFE_CLASSIC;
export const COTTAGE_STYLES: BuildingSpec[] = OWN_ART ? COTTAGE_OWN : COTTAGE_CLASSIC_HUES.map((roofHue) => ({ ...COTTAGE_ART, roofHue }));

export const buildingHeight = (s: BuildingSpec) => roofHeight(s.roofExtra) + s.wallH - 6;

/** Darker and lighter versions of a #rrggbb colour. */
const STONE = { base: '#c4b8a4', light: '#ddd3c0', dark: '#9a8d7c' };

function drawWallKind(p: Pen, s: BuildingSpec, x: number, y: number, w: number, h: number) {
  const { R } = p;
  if (!s.wall || s.wall === 'logs') return drawWall(p, x, y, w, h);
  R(x, y, w, h, SL.outline);
  if (s.wall === 'planks') {
    const c = s.wallColor ?? SL.woodLight;
    R(x + 1, y, w - 2, h - 1, c);
    R(x + 1, y, w - 2, 1, shade(c, 0.35));
    for (let bx = x + 7; bx < x + w - 2; bx += 7) R(bx, y + 1, 1, h - 2, shade(c, -0.16));
    R(x + 1, y + h - 4, w - 2, 3, shade(c, -0.22));
  } else if (s.wall === 'plaster') {
    R(x + 1, y, w - 2, h - 1, SL.cream);
    const beam = SL.woodDark;
    R(x + 1, y, w - 2, 3, beam);
    R(x + 1, y + h - 4, w - 2, 3, beam);
    R(x + 1, y + Math.floor(h / 2) + 6, w - 2, 2, beam);
    for (let bx = x + 1; bx < x + w - 2; bx += 24) R(bx, y, 3, h - 1, beam);
    R(x + w - 4, y, 3, h - 1, beam);
    // Diagonal braces in the two corner bays only, clear of the door and windows.
    for (let i = 0; i < 8; i++) {
      R(x + 4 + i * 2, y + h - 5 - i, 2, 1, beam);
      R(x + w - 6 - i * 2, y + h - 5 - i, 2, 1, beam);
    }
  } else {
    R(x + 1, y, w - 2, h - 1, STONE.base);
    for (let row = 0, ry = y + 1; ry < y + h - 1; row++, ry += 5) {
      R(x + 1, ry + 4, w - 2, 1, STONE.dark);
      for (let bx = x + 1 + (row % 2) * 6; bx < x + w - 2; bx += 12) {
        R(bx, ry, 1, Math.min(4, y + h - 1 - ry), STONE.dark);
        R(bx + 1, ry, Math.min(9, x + w - 2 - bx), 1, STONE.light);
      }
    }
  }
}

function drawWindowKind(p: Pen, s: BuildingSpec, x: number, y: number, lit: boolean) {
  const { R } = p;
  if (s.arched) {
    // 12 wide, 16 tall with a round top; (x, y) is the top-left of a plain window's frame, so it rises 6px higher.
    const top = y - 6;
    R(x + 3, top, 6, 1, SL.outline);
    R(x + 1, top + 1, 10, 2, SL.outline);
    R(x, top + 3, 12, 13, SL.outline);
    R(x + 3, top + 1, 6, 1, lit ? SL.lit : SL.sky);
    R(x + 2, top + 2, 8, 1, lit ? SL.lit : SL.sky);
    R(x + 1, top + 3, 10, 12, lit ? SL.lit : SL.sky);
    if (!lit) R(x + 2, top + 4, 2, 4, '#d6f1cd');
    R(x + 6, top + 1, 1, 14, SL.outline);
    R(x + 1, top + 8, 10, 1, SL.outline);
    R(x - 1, top + 15, 14, 2, SL.outline);
    R(x, top + 15, 12, 1, s.wall === 'stone' ? STONE.light : SL.woodLight);
  } else drawWindow(p, x, y, lit);
  if (s.shutters) {
    const h = s.arched ? 16 : 10;
    const ty = s.arched ? y - 6 : y;
    for (const sx of [x - 5, x + 12]) {
      R(sx, ty, 5, h, SL.outline);
      R(sx + 1, ty + 1, 3, h - 2, s.shutters);
      for (let ly = ty + 2; ly < ty + h - 1; ly += 2) R(sx + 1, ly, 3, 1, shade(s.shutters, -0.18));
    }
  }
}

function drawDoorKind(p: Pen, s: BuildingSpec, x: number, y: number) {
  if (!s.doorColor) return drawDoor(p, x, y);
  const { R } = p;
  R(x, y, 12, 14, SL.outline);
  R(x + 1, y + 1, 10, 13, s.doorColor);
  R(x + 1, y + 1, 10, 1, shade(s.doorColor, 0.3));
  R(x + 3, y + 3, 6, 4, shade(s.doorColor, -0.2));
  R(x + 3, y + 8, 6, 4, shade(s.doorColor, -0.2));
  R(x + 9, y + 8, 1, 2, SL.gold);
}

/** A striped awning 4px wider than `w`, hanging from y with a scalloped edge. */
function drawAwning(p: Pen, x: number, y: number, w: number, [a, b]: [string, string]) {
  const { R } = p;
  R(x - 3, y - 1, w + 6, 8, SL.outline);
  for (let i = 0, sx = x - 2; sx < x + w + 2; i++, sx += 3) R(sx, y, Math.min(3, x + w + 2 - sx), 6, i % 2 ? b : a);
  for (let i = 0, sx = x - 2; sx < x + w + 2; i++, sx += 3) {
    R(sx, y + 6, Math.min(3, x + w + 2 - sx), 1, i % 2 ? b : a);
    R(sx, y + 7, Math.min(3, x + w + 2 - sx), 1, SL.outline);
  }
  R(x - 2, y, w + 4, 1, shade(a, 0.3));
}

/** Building image: roof, front wall, door and windows. Its bottom edge is the building's bottom edge; the wall starts 2px in. */
function drawBuilding(s: BuildingSpec, lit: boolean): Pen {
  const w = s.tiles * 16;
  const roofW = w + 4;
  const H = buildingHeight(s);
  const p = pen(roofW, H);
  const { R } = p;
  const wallY = H - s.wallH;
  drawWallKind(p, s, 2, wallY, w, s.wallH);
  const doorX = 2 + s.door - 6;
  if (s.columns) {
    // Steps, then a stone column either side of the door.
    R(doorX - 14, H - 5, 40, 5, SL.outline);
    R(doorX - 13, H - 4, 38, 2, STONE.light);
    R(doorX - 13, H - 2, 38, 2, STONE.dark);
    for (const cx of [doorX - 12, doorX + 18]) {
      R(cx, wallY + 4, 6, s.wallH - 9, SL.outline);
      R(cx + 1, wallY + 6, 4, s.wallH - 12, STONE.light);
      R(cx + 3, wallY + 6, 1, s.wallH - 12, STONE.base);
      R(cx - 1, wallY + 3, 8, 3, SL.outline);
      R(cx, wallY + 4, 6, 1, STONE.light);
    }
    // A stone lintel over the door.
    R(doorX - 4, H - 21, 20, 4, SL.outline);
    R(doorX - 3, H - 20, 18, 2, STONE.light);
    drawDoorKind(p, s, doorX, H - 19);
  } else drawDoorKind(p, s, doorX, H - 15);
  R(doorX - 2, H - 2, 16, 2, s.columns ? STONE.dark : SL.woodDark);
  for (const [wx, wy] of s.windows) {
    drawWindowKind(p, s, 2 + wx - 6, wallY + wy - 5, lit);
    if (s.flowerRow === wy) {
      // A flower box under the window.
      const bx = 2 + wx - 8;
      const by = wallY + wy + 6;
      R(bx, by, 16, 4, SL.outline);
      R(bx + 1, by + 1, 14, 2, SL.tan);
      for (let i = 0; i < 4; i++) {
        R(bx + 2 + i * 4, by - 2, 2, 2, [SL.rose, SL.gold, SL.pink, SL.blue][i]);
        R(bx + 2 + i * 4, by, 2, 1, SL.leaf);
      }
    }
    if (s.awning) drawAwning(p, 2 + wx - 8, wallY + wy - 14, 16, s.awning);
  }
  if (s.awning) drawAwning(p, doorX - 3, H - 24, 18, s.awning);
  if (s.porch) {
    // A little shingled roof over the door, on two posts.
    const py = H - 26;
    for (const px of [doorX - 8, doorX + 17]) {
      R(px, py + 6, 3, 26 - 6, SL.outline);
      R(px + 1, py + 6, 1, 26 - 7, SL.woodLight);
    }
    R(doorX - 11, py, 34, 8, SL.outline);
    R(doorX - 10, py + 1, 32, 3, s.porch);
    R(doorX - 10, py + 4, 32, 2, shade(s.porch, -0.2));
    R(doorX - 10, py + 1, 32, 1, shade(s.porch, 0.3));
  }
  if (s.sign) {
    // A hanging sign on a bracket to the right of the door.
    const sx = doorX + 18;
    const sy = wallY + 4;
    R(sx - 2, sy, 14, 2, SL.outline);
    R(sx + 1, sy + 2, 1, 3, SL.outline);
    R(sx + 8, sy + 2, 1, 3, SL.outline);
    R(sx - 1, sy + 5, 12, 11, SL.outline);
    R(sx, sy + 6, 10, 9, SL.woodLight);
    if (s.sign === 'cup') {
      R(sx + 2, sy + 9, 5, 4, SL.outline);
      R(sx + 3, sy + 9, 3, 3, SL.cream);
      R(sx + 7, sy + 10, 1, 1, SL.outline);
      R(sx + 4, sy + 7, 1, 1, lit ? SL.gold : '#ffffff');
    } else {
      R(sx + 2, sy + 8, 6, 5, SL.paper);
      R(sx + 5, sy + 8, 1, 5, SL.rose);
    }
  }
  const chimneyAt = s.chimney === 'left' ? 14 : roofW - 26;
  if (s.chimney) drawChimney(p, chimneyAt, 0);
  const roof = pen(roofW, roofHeight(s.roofExtra));
  drawRoof(roof, 0, 0, roofW, s.roofExtra);
  if (s.roofHue) shiftHue(roof, s.roofHue, s.roofSat ?? 0.9);
  p.ctx.drawImage(roof.canvas, 0, s.chimney ? 4 : 0);
  const roofTop = s.chimney ? 4 : 0;
  if (s.dormer) {
    // A window in the roof under its own little gable.
    const dx = Math.round(roofW / 2) - 9;
    const dy = roofTop + 22;
    R(dx, dy + 6, 18, 16, SL.outline);
    R(dx + 1, dy + 7, 16, 14, SL.woodLight);
    for (let i = 0; i < 6; i++) R(dx + 8 - i * 2 - 1, dy + i, 4 + i * 4, 1, SL.outline);
    for (let i = 1; i < 6; i++) R(dx + 9 - i * 2, dy + i, i * 4 - 2, 1, SL.rose);
    drawWindow(p, dx + 3, dy + 9, lit);
  }
  if (s.clock) {
    // A clock face in the middle of the roof.
    const cx = Math.round(roofW / 2);
    const cy = roofTop + 26;
    p.C(cx, cy, 9, SL.outline);
    p.C(cx, cy, 8, STONE.light);
    p.C(cx, cy, 6, lit ? SL.lit : SL.cream);
    R(cx, cy - 5, 1, 5, SL.outline);
    R(cx, cy, 4, 1, SL.outline);
    for (const [ox, oy] of [[0, -6], [6, 0], [0, 6], [-6, 0]]) R(cx + ox, cy + oy, 1, 1, SL.ink);
  }
  if (s.book) {
    // An open book above the door marks the library.
    const bx = 2 + s.door - 8;
    const by = wallY - 4;
    R(bx, by, 16, 9, SL.outline);
    R(bx + 1, by + 1, 6, 6, SL.paper);
    R(bx + 9, by + 1, 6, 6, SL.paper);
    R(bx + 2, by + 3, 4, 1, SL.woodMid);
    R(bx + 10, by + 3, 4, 1, SL.woodMid);
    R(bx + 2, by + 5, 3, 1, SL.woodMid);
    R(bx + 10, by + 5, 3, 1, SL.woodMid);
    R(bx + 7, by + 1, 2, 7, lit ? SL.gold : SL.rose);
  }
  if (s.cup) {
    // A cup of tea on a little board above the door.
    const bx = 2 + s.door - 8;
    const by = wallY - 6;
    R(bx, by, 16, 11, SL.outline);
    R(bx + 1, by + 1, 14, 9, SL.woodLight);
    R(bx + 4, by + 4, 7, 5, SL.outline);
    R(bx + 5, by + 4, 5, 4, SL.cream);
    R(bx + 5, by + 4, 5, 1, SL.tanDark);
    R(bx + 11, by + 5, 2, 2, SL.outline);
    R(bx + 5, by + 2, 1, 1, lit ? SL.gold : '#ffffff');
    R(bx + 8, by + 1, 1, 2, lit ? SL.gold : '#ffffff');
  }
  return p;
}

/**
 * The fountain in the town square (48x44, standing on 3x2 tiles): a wide oval stone basin, a column with a raised
 * bowl, and a jet that splashes down into the basin. Dry, it waits for the town goal.
 */
function drawFountain(dry = false): Pen {
  const p = pen(48, 44);
  const stone = '#d6d0c4';
  const stoneMid = '#c2bbae';
  const stoneDark = '#9d958a';
  const water = dry ? '#b4bdb2' : '#7ec3d9';
  const shine = '#d6f1ff';
  const ellipse = (cx: number, cy: number, rx: number, ry: number, c: string) => {
    for (let y = -ry; y <= ry; y++) {
      const half = Math.round(rx * Math.sqrt(1 - (y / (ry + 0.5)) ** 2));
      p.R(cx - half, cy + y, half * 2, 1, c);
    }
  };
  // The basin: an outline, its stone side, the rim and the pool.
  ellipse(24, 34, 23, 9, SL.outline);
  ellipse(24, 34, 22, 8, stoneDark);
  ellipse(24, 32, 22, 7, stoneMid);
  ellipse(24, 31, 21, 6, stone);
  ellipse(24, 31, 18, 4, water);
  if (!dry) {
    p.R(12, 30, 4, 1, shine);
    p.R(30, 33, 5, 1, shine);
    p.R(20, 34, 3, 1, shine);
  } else {
    p.R(14, 31, 3, 1, stoneDark);
    p.R(31, 30, 2, 1, stoneDark);
  }
  // The column and the raised bowl.
  p.R(21, 14, 6, 18, SL.outline);
  p.R(22, 15, 4, 16, stone);
  p.R(22, 15, 1, 16, '#ece7dc');
  ellipse(24, 15, 9, 3, SL.outline);
  ellipse(24, 14, 8, 2, stone);
  ellipse(24, 14, 6, 1, water);
  p.R(23, 7, 2, 6, SL.outline);
  p.R(22, 6, 4, 2, stone);
  if (!dry) {
    // The jet, and water spilling from the bowl into the basin.
    p.R(23, 0, 2, 7, water);
    p.R(23, 0, 1, 2, shine);
    p.R(20, 2, 1, 4, water);
    p.R(27, 2, 1, 4, water);
    p.R(15, 15, 1, 12, water);
    p.R(32, 15, 1, 12, water);
    p.R(15, 26, 2, 1, shine);
    p.R(31, 26, 2, 1, shine);
  }
  return p;
}

/** The round cobbled circle under the fountain (112x72): grey stones in rows, a darker edge. */
function drawFountainPlaza(): Pen {
  const p = pen(112, 72);
  const rx = 55;
  const ry = 35;
  for (let y = 0; y < 72; y++) {
    const dy = (y + 0.5 - 36) / ry;
    if (Math.abs(dy) >= 1) continue;
    const half = Math.round(rx * Math.sqrt(1 - dy * dy));
    const x0 = 56 - half;
    p.R(x0, y, half * 2, 1, '#a9a196');
    if (half > 2) p.R(x0 + 2, y, half * 2 - 4, 1, '#cfc9bd');
    // Brick rows: a mortar line every 5 rows, and joints offset row by row.
    if (y % 5 === 0 && half > 3) p.R(x0 + 2, y, half * 2 - 4, 1, '#b8b1a5');
    else if (half > 3) for (let x = x0 + 3 + (Math.floor(y / 5) % 2) * 4; x < x0 + half * 2 - 3; x += 8) p.R(x, y, 1, 1, '#b8b1a5');
  }
  return p;
}

/** A mailbox on a post (12x18): frame 0 with its flag down, frame 1 with the flag up (a note is waiting). */
function drawMailbox(): Pen {
  const p = pen(24, 18);
  for (let f = 0; f < 2; f++) {
    const x = f * 12;
    p.R(x + 5, 8, 2, 10, SL.outline);
    p.R(x + 1, 2, 9, 7, SL.outline);
    p.R(x + 2, 3, 7, 5, SL.blue);
    p.R(x + 2, 3, 7, 1, '#a9cfd9');
    p.R(x + 3, 5, 3, 1, SL.outline);
    if (f) {
      p.R(x + 10, 0, 1, 6, SL.outline);
      p.R(x + 10, 0, 2, 2, SL.rose);
    } else p.R(x + 10, 5, 2, 1, SL.rose);
  }
  return p;
}

/** The town noticeboard: a wooden board with pinned notes on two posts (24x26). */
function drawNoticeboard(): Pen {
  const p = pen(24, 26);
  p.R(3, 12, 3, 14, SL.outline);
  p.R(18, 12, 3, 14, SL.outline);
  p.R(4, 12, 1, 13, SL.woodMid);
  p.R(19, 12, 1, 13, SL.woodMid);
  p.R(0, 1, 24, 16, SL.outline);
  p.R(1, 2, 22, 14, SL.woodMid);
  p.R(1, 2, 22, 1, SL.woodLight);
  p.R(0, 0, 24, 2, SL.outline);
  const note = (x: number, y: number, w: number, h: number, c: string) => {
    p.R(x, y, w, h, c);
    p.R(x + 1, y + 2, w - 2, 1, SL.woodDark);
    p.R(x + Math.floor(w / 2), y, 1, 1, SL.rose);
  };
  note(3, 4, 7, 8, SL.paper);
  note(12, 4, 8, 5, SL.cream);
  note(12, 10, 6, 5, '#d6f1cd');
  return p;
}
// ---------------- props ----------------

const FLOWER_KINDS: FlowerKind[] = ['rose', 'tulip', 'sun', 'bell', 'gold'];
/** Frame index in the 'plot' sheet for a planted kind and stage (1..3). Frame 0 is bare soil. */
export const plotFrame = (kind: FlowerKind | null, stage: number) => (kind && stage > 0 ? 1 + FLOWER_KINDS.indexOf(kind) * 3 + (stage - 1) : 0);
const PLOT = { w: 16, h: 24 };

function drawPlots(): Pen {
  const frames = 1 + FLOWER_KINDS.length * 3;
  const p = pen(PLOT.w * frames, PLOT.h);
  // Bloom for each kind: [sheet, column, row].
  const bloom: Record<FlowerKind, [Src, number, number]> = {
    rose: ['biom', 7, 3],
    tulip: ['biom', 6, 3],
    sun: ['biom', 7, 2],
    bell: ['biom', 5, 3],
    gold: ['plants', 4, 0],
  };
  // Freshly dug soil: the path dirt, a little darker so it stands out on grass.
  for (let f = 0; f < frames; f++) cell(p, 'dirt', 3, 3, f * PLOT.w, 8);
  shiftHue(p, -6, 1.25, 0.72);
  for (let f = 0; f < frames; f++) {
    const x = f * PLOT.w;
    if (f === 0) continue;
    const kind = FLOWER_KINDS[Math.floor((f - 1) / 3)];
    const stage = ((f - 1) % 3) + 1;
    const grain = kind === 'gold';
    if (stage === 1) cell(p, 'plants', 1, grain ? 0 : 1, x, 4);
    else if (stage === 2) cell(p, 'plants', 2, grain ? 0 : 1, x, 4);
    else {
      const [src, c, r] = bloom[kind];
      cell(p, src, c, r, x, 4);
      if (grain) {
        p.R(x + 2, 3, 1, 1, '#ffffff');
        p.R(x + 13, 6, 1, 1, '#ffffff');
      }
    }
  }
  return p;
}

/** Small ground decorations: flowers, a sprout, a mushroom, a pebble. */
export const DECOR_FRAMES = 6;
function drawDecor(): Pen {
  const p = pen(16 * DECOR_FRAMES, 16);
  const cells: [number, number][] = [[6, 2], [6, 3], [5, 3], [5, 1], [6, 0], [6, 4]];
  cells.forEach(([c, r], i) => cell(p, 'biom', c, r, i * 16, 0));
  return p;
}

function drawFence(): Pen {
  const p = pen(112, 16);
  cell(p, 'fences', 1, 3, 0, 0);
  for (let i = 1; i < 6; i++) cell(p, 'fences', 2, 3, i * 16, 0);
  cell(p, 'fences', 3, 3, 96, 0);
  return p;
}

function drawTree(fruit: boolean): Pen {
  const p = pen(32, 32);
  blit(p, 'biom', fruit ? 48 : 16, 0, 32, 32, 0, 0);
  return p;
}

function drawSign(): Pen {
  const p = pen(16, 16);
  blit(p, 'mwObjects', 0, 0, 16, 16, 0, 0);
  return p;
}

function drawRocks(): Pen {
  const p = pen(96, 16);
  blit(p, 'rock', 0, 0, 96, 16, 0, 0);
  return p;
}

function drawGlow(): Pen {
  const p = pen(64, 64);
  const g = p.ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,214,130,0.9)');
  g.addColorStop(0.4, 'rgba(255,180,90,0.35)');
  g.addColorStop(1, 'rgba(255,160,70,0)');
  p.ctx.fillStyle = g;
  p.ctx.fillRect(0, 0, 64, 64);
  return p;
}

/** The warm wooden wall rooms sit in: vertical planks with a darker seam and a faint grain. Tiles seamlessly. */
function drawBackdrop(): Pen {
  const p = pen(32, 32);
  p.R(0, 0, 32, 32, '#3d2415');
  for (const x of [0, 16]) {
    p.R(x, 0, 1, 32, '#2a170c');
    p.R(x + 1, 0, 1, 32, '#4a2c19');
  }
  p.R(6, 4, 1, 9, '#452917');
  p.R(11, 19, 1, 8, '#452917');
  p.R(22, 2, 1, 7, '#452917');
  p.R(27, 15, 1, 11, '#452917');
  p.R(1, 22, 15, 1, '#2a170c');
  p.R(17, 9, 15, 1, '#2a170c');
  return p;
}

/**
 * The study-time dimmer, multiplied over a room: white (no change) in the middle, stepping out through a few
 * rings to an evening blue-violet. Drawn small with hard steps and scaled up, so the light falls off in pixel bands.
 */
function drawDimmer(): Pen {
  const size = 384;
  const p = pen(size, size);
  const steps: [number, string][] = [
    [192, '#463b66'],
    [28, '#5f5180'],
    [22, '#86759b'],
    [16, '#b8a6b4'],
    [11, '#ffffff'],
  ];
  const c = size / 2;
  for (const [r, col] of steps) {
    p.ctx.fillStyle = col;
    for (let y = 0; y < size; y++) {
      const dy = y + 0.5 - c;
      if (Math.abs(dy) > r) continue;
      const half = Math.round(Math.sqrt(r * r - dy * dy));
      p.ctx.fillRect(c - half, y, half * 2, 1);
    }
  }
  return p;
}

function drawWisp(): Pen {
  const p = pen(64, 40);
  const g = p.ctx.createRadialGradient(32, 20, 0, 32, 20, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  p.ctx.fillStyle = g;
  p.ctx.scale(1, 0.66);
  p.ctx.fillRect(0, 0, 64, 64);
  return p;
}

// ---------------- garden and pond ----------------

/** Copies a whole source sheet as-is (for addSheet). */
function sheet(src: Src, w: number, h: number): Pen {
  const p = pen(w, h);
  blit(p, src, 0, 0, w, h, 0, 0);
  return p;
}

/** Fence pieces, 16x16 frames numbered row by row from the Sprout Lands fence sheet (4x4). */
export const FENCE = { tl: 1, tr: 3, bl: 9, br: 11, h: 14, v: 4, endL: 13, endR: 15 } as const;

/** Grown crops for the vegetable field: wheat (frames 0-1) and beetroot (2-3). */
function drawCrops(): Pen {
  const p = pen(64, 16);
  cell(p, 'plants', 3, 0, 0, 0);
  cell(p, 'plants', 4, 0, 16, 0);
  cell(p, 'plants', 3, 1, 32, 0);
  cell(p, 'plants', 4, 1, 48, 0);
  return p;
}

/** Bushes: with berries (0) and plain (1). */
function drawBushes(): Pen {
  const p = pen(32, 16);
  cell(p, 'biom', 0, 3, 0, 0);
  cell(p, 'biom', 1, 3, 16, 0);
  return p;
}

/** The north-south bridge: top end (0), planks (1), bottom end (2). */
function drawBridge(): Pen {
  const p = pen(48, 16);
  blit(p, 'bridge', 0, 0, 16, 16, 0, 0);
  blit(p, 'bridge', 0, 16, 16, 16, 16, 0);
  blit(p, 'bridge', 0, 32, 16, 16, 32, 0);
  return p;
}

/** Pond things: lily pads (0, 1), reeds (2), rocks in water (3, 4), a log (5). */
function drawPondProps(): Pen {
  const p = pen(96, 16);
  cell(p, 'biom', 7, 4, 0, 0);
  cell(p, 'biom', 8, 4, 16, 0);
  cell(p, 'alex', 5, 7, 32, 0);
  cell(p, 'alex', 3, 8, 48, 0);
  cell(p, 'alex', 4, 8, 64, 0);
  cell(p, 'alex', 5, 8, 80, 0);
  return p;
}

/** A garden bench, seen from the front path: the seat (drawn under a sitter) and the backrest (drawn over them). */
function drawBench(): { seat: Pen; back: Pen } {
  const seat = pen(30, 12);
  seat.R(0, 0, 30, 8, SL.outline);
  seat.R(1, 1, 28, 6, SL.wood);
  seat.R(1, 1, 28, 1, SL.woodLight);
  seat.R(1, 4, 28, 1, SL.woodMid);
  seat.R(2, 8, 3, 4, SL.outline);
  seat.R(25, 8, 3, 4, SL.outline);
  outline(seat, SL.outline);
  const back = pen(32, 10);
  back.R(1, 0, 30, 7, SL.outline);
  back.R(2, 1, 28, 2, SL.woodMid);
  back.R(2, 1, 28, 1, SL.woodLight);
  back.R(2, 4, 28, 2, SL.woodMid);
  back.R(3, 7, 3, 3, SL.outline);
  back.R(26, 7, 3, 3, SL.outline);
  return { seat, back };
}

/** A street lamp: a dark post with a lantern on top (frame 0 unlit, 1 lit). */
function drawLamp(): Pen {
  const p = pen(20, 30);
  for (let f = 0; f < 2; f++) {
    const x = f * 10;
    p.R(x + 4, 8, 2, 20, SL.outline);
    p.R(x + 2, 27, 6, 3, SL.outline);
    p.R(x + 1, 2, 8, 7, SL.outline);
    p.R(x + 2, 3, 6, 5, f ? SL.lit : '#cfe3dc');
    p.R(x + 3, 0, 4, 2, SL.outline);
  }
  return p;
}

/** A picnic blanket with a basket and fruit: for two (36x22), four (52x34) or six (68x34). */
function drawPicnic(seats: 2 | 4 | 6 = 2): Pen {
  const w = seats === 2 ? 36 : seats === 4 ? 52 : 68;
  const h = seats === 2 ? 22 : 34;
  const p = pen(w, h);
  // A red and cream checked blanket (the big ones in sage and cream, the six in sky blue).
  const check = seats === 2 ? SL.rose : seats === 4 ? '#9bbf8a' : '#a9cfd9';
  p.R(1, 6, w - 2, h - 6, SL.outline);
  for (let y = 0; y < (h - 8) / 2; y++) for (let x = 0; x < (w - 4) / 2; x++) p.R(2 + x * 2, 7 + y * 2, 2, 2, (x + y) % 2 ? SL.cream : check);
  p.R(4, 0, 12, 9, SL.outline);
  p.R(5, 3, 10, 5, SL.tan);
  p.R(5, 3, 10, 1, '#eeba77');
  p.R(6, 1, 8, 1, SL.tanDark);
  cell(p, 'biom', 1, 2, 18, 4);
  return p;
}
// ---------------- interiors (house and library) ----------------

/** One stretch of back wall and floor: wallpaper, wainscot and floor swatches (x, y in the Bitglow floor sheet). */
interface RoomZone {
  /** Paint our own wall over the pack's: 'library' is blue-striped paper over red panelling; 'cafe' is mint stripes over
   *  wood, with a cream and terracotta chequered floor. */
  wall?: 'library' | 'cafe' | 'lilac';
  x0: number;
  x1: number;
  paper: [number, number];
  wainscot: [number, number];
  floor: [number, number];
}
export interface RoomSpec {
  cols: number;
  /** The last row is the front wall with the door. */
  rows: number;
  wallRows: number;
  door: number;
  zones: RoomZone[];
  /** An inner wall coming down from the back wall: x (px) and where it ends. */
  partition?: { x: number; end: number };
  /** Window frames (top-left, px): the glass is the 'window' sheet, placed by the scene. */
  windows: [number, number][];
}

const PAPER = { pink: [16, 160], cream: [16, 16], mint: [80, 16], white: [144, 16] } as const satisfies Record<string, [number, number]>;
const WAINSCOT = { grey: [16, 48], light: [80, 48], dark: [144, 48] } as const satisfies Record<string, [number, number]>;
const FLOOR = { planks: [16, 80], darkPlanks: [144, 80], tiles: [16, 192] } as const satisfies Record<string, [number, number]>;

/** The house: three rooms side by side along the back wall (bedroom, living room, kitchen), open at the front. */
export const HOUSE_ROOM: RoomSpec = {
  cols: 26,
  rows: 14,
  wallRows: 4,
  door: 12,
  zones: [
    { x0: 16, x1: 144, paper: PAPER.pink, wainscot: WAINSCOT.light, floor: FLOOR.planks, wall: 'lilac' },
    { x0: 144, x1: 272, paper: PAPER.cream, wainscot: WAINSCOT.light, floor: FLOOR.planks },
    { x0: 272, x1: 400, paper: PAPER.mint, wainscot: WAINSCOT.grey, floor: FLOOR.tiles },
  ],
  partition: { x: 144, end: 128 },
  windows: [
    [152, 8],
    [240, 8],
  ],
};

/** The library: bookcases along the back wall, two desks side by side in the middle. */
export const LIBRARY_ROOM: RoomSpec = {
  cols: 17,
  rows: 12,
  wallRows: 3,
  door: 8,
  zones: [{ x0: 16, x1: 256, paper: PAPER.cream, wainscot: WAINSCOT.dark, floor: FLOOR.darkPlanks }],
  windows: [[124, 8]],
};
/** The town library: wider, with room for five study tables of two. */
export const TOWN_LIBRARY_ROOM: RoomSpec = {
  cols: 30,
  rows: 18,
  wallRows: 3,
  door: 15,
  zones: [{ x0: 16, x1: 464, paper: PAPER.cream, wainscot: WAINSCOT.dark, floor: FLOOR.planks, wall: 'library' }],
  windows: [[220, 8]],
};
/** The town café: a pink-papered room with a tiled floor, small tables and a counter. */
export const HUB_ROOM: RoomSpec = {
  cols: 30,
  rows: 18,
  wallRows: 3,
  door: 15,
  zones: [{ x0: 16, x1: 464, paper: PAPER.mint, wainscot: WAINSCOT.light, floor: FLOOR.planks }],
  windows: [[56, 8], [184, 8], [264, 8], [392, 8]],
};
export const CAFE_ROOM: RoomSpec = {
  cols: 19,
  rows: 12,
  wallRows: 3,
  door: 9,
  zones: [{ x0: 16, x1: 288, paper: PAPER.pink, wainscot: WAINSCOT.light, floor: FLOOR.tiles, wall: 'cafe' }],
  windows: [[24, 8], [248, 8]],
};
type Part = readonly [Src, number, number, number, number];
const one = (src: Src, x: number, y: number, w: number, h: number): Part[] => [[src, x, y, w, h]];

/** Furniture pieces (Bitglow, LimeZu, and our own drawings for the café and library), packed into the 'room-items' texture. */
const ROOM_ITEMS = {
  bed: one('bgBeds', 64, 184, 48, 56),
  /** The bed's duvet alone, drawn over whoever lies in the bed. */
  bedCover: one('bgBeds', 64, 201, 48, 39),
  nightstand: one('bgWardrobes', 160, 20, 16, 20),
  nightstandSmall: one('bgWardrobes', 177, 20, 14, 20),
  wardrobe: one('bgWardrobes', 16, 32, 48, 64),
  painting: one('bgBedroom', 132, 19, 40, 26),
  bedLamp: one('bgBedroom', 98, 53, 12, 19),
  rugBlue: one('bgBedroom', 94, 128, 68, 48),
  sofaL: one('bgLiving', 145, 16, 31, 48),
  sofaR: one('bgLiving', 192, 16, 31, 48),
  fireplace: one('bgLiving', 480, 80, 32, 48),
  rugRed: one('bgLiving', 16, 336, 64, 32),
  rugRound: one('bgLiving', 416, 256, 48, 32),
  coffeeTable: one('bgLiving', 568, 182, 32, 16),
  table: one('bgLiving', 16, 160, 48, 32),
  chairDown: one('bgLiving', 128, 144, 16, 32),
  /** The same chair seen from behind (its back towards you). */
  chairUp: one('bgLiving', 176, 144, 16, 32),
  chairLeft: one('bgLiving', 224, 144, 16, 32),
  chairRight: one('bgLiving', 256, 144, 16, 32),
  fridge: one('bgKitchen', 356, 24, 24, 56),
  drawers: one('bgKitchen', 144, 80, 32, 42),
  stove: one('bgKitchen', 192, 80, 32, 42),
  sink: one('bgKitchen', 288, 80, 32, 16),
  // Wall cupboards: the left two doors and the right end of the four-door row, so both ends keep their edge.
  cupboards: [
    ['bgKitchen', 192, 9, 64, 23],
    ['bgKitchen', 288, 9, 32, 23],
  ],
  floorLamp: one('bgDecor', 16, 16, 16, 46),
  plant: one('bgDecor', 16, 81, 15, 30),
  plantRound: one('bgDecor', 80, 80, 16, 31),
  plantTall: one('bgDecor', 48, 80, 16, 31),
  clock: one('bgDecor', 16, 128, 16, 16),
  armchair: one('bgLiving', 240, 32, 32, 32),
  // Library (LimeZu Modern Interiors)
  bookcases: one('lzInteriors', 160, 1094, 96, 34),
  bookcases2: one('lzInteriors', 160, 1142, 96, 34),
  globe: one('lzInteriors', 193, 1057, 13, 21),
  worldMap: one('lzInteriors', 160, 1065, 32, 19),
  libFireplace: one('lzInteriors', 64, 1080, 32, 52),
  lzDesk: one('lzInteriors', 80, 949, 32, 21),
  // The same desk, as a seat at home (the library draws its desks itself).
  studyDesk: one('lzInteriors', 80, 949, 32, 21),
  lzChairBack: one('lzInteriors', 210, 993, 12, 22),
  lzLamp: one('lzInteriors', 226, 920, 12, 18),
  lzGlobe: one('lzInteriors', 209, 577, 13, 21),
  bookcaseB: one('lzInteriors', 192, 1094, 32, 34),
  bookcaseC: one('lzInteriors', 224, 1094, 32, 34),
  palm: one('lzInteriors', 213, 704, 23, 31),
  bushPlant: one('lzInteriors', 167, 713, 18, 31),
  rugGold: one('lzInteriors', 114, 244, 60, 40),
  rugRunner: one('lzInteriors', 212, 178, 40, 60),
  doormat: one('lzInteriors', 181, 254, 24, 18),
  // More pieces for the furniture shop (see src/logic/home.ts).
  floorLampTall: one('bgDecor', 48, 15, 16, 47),
  armchairGrey: one('bgLiving', 240, 96, 32, 32),
  sofa: one('bgLiving', 16, 32, 48, 32),
  sofaGrey: one('bgLiving', 16, 96, 48, 32),
  stool: one('bgLiving', 488, 185, 16, 16),
  // The same stool, for seats beside a table: you sit side-on, facing it (stoolR faces right).
  stoolR: one('bgLiving', 488, 185, 16, 16),
  stoolL: one('bgLiving', 488, 185, 16, 16),
  roundTable: one('bgLiving', 16, 208, 32, 32),
  bookcase: one('lzInteriors', 160, 1094, 32, 34),
  dresser: one('bgWardrobes', 208, 24, 48, 40),
  vanity: one('bgWardrobes', 16, 304, 32, 44),
  mirror: one('bgDecor', 160, 64, 16, 46),
  rugCream: one('bgLiving', 16, 256, 64, 32),
  rugOval: one('bgBedroom', 17, 128, 62, 48),
  fairyLights: one('bgBedroom', 96, 80, 46, 26),
  paintingHills: one('bgDecor', 112, 96, 32, 16),
  paintingCity: one('bgDecor', 112, 64, 32, 16),
  // Our own café and library pieces (drawOwnFurniture).
  cafeCounter: one('own', 0, 0, 112, 44),
  menuBoard: one('own', 112, 0, 48, 30),
  cafeShelf: one('own', 160, 0, 64, 22),
  bunting: one('own', 0, 48, 96, 12),
  ladder: one('own', 160, 48, 14, 48),
  coffeeSacks: one('own', 176, 48, 26, 20),
  bookPile: one('own', 204, 66, 16, 14),
  pastryCase: one('own', 0, 64, 40, 30),
  // The red-wood library set.
  redBookcase: one('own', 0, 128, 32, 48),
  redBookcase2: one('own', 32, 128, 32, 48),
  grandClock: one('own', 64, 128, 20, 50),
  bigGlobe: one('own', 88, 128, 32, 34),
  blueArmchair: one('own', 120, 128, 24, 26),
  redRug: one('own', 144, 128, 72, 44),
  readingLamp: one('own', 216, 128, 16, 30),
  // The café set.
  bistroTable: one('own', 0, 176, 26, 28),
  hangingPlant: one('own', 26, 176, 14, 24),
  flowerBox: one('own', 40, 176, 28, 10),
  cafeSign: one('own', 86, 176, 40, 14),
  // Studying at the café: a bistro table with a laptop, and things to put on bigger tables.
  bistroTableStudy: one('own', 0, 208, 26, 28),
  laptop: one('own', 26, 208, 14, 10),
  notebooks: one('own', 40, 208, 12, 9),
  // The café's own colours: rose chairs and sofas.
  roseChairDown: one('livingRose', 128, 144, 16, 32),
  roseChairLeft: one('livingRose', 224, 144, 16, 32),
  roseChairRight: one('livingRose', 256, 144, 16, 32),
  roseSofaL: one('livingRose', 145, 16, 31, 48),
  roseSofaR: one('livingRose', 192, 16, 31, 48),
  // The café's booths: a high-backed bench, its table, and the bench facing it (seen from behind).
  boothBench: one('own', 32, 240, 36, 24),
  boothTable: one('own', 104, 240, 36, 20),
  boothBenchBack: one('own', 68, 240, 36, 16),
  // The Study Hub's own set: pale study tables, sunny, lilac and sage chairs, carrels, a big planning board.
  paleTable: one('livingPale', 16, 160, 48, 32),
  paleRoundTable: one('livingPale', 16, 208, 32, 32),
  sunChairDown: one('livingSun', 128, 144, 16, 32),
  sunChairLeft: one('livingSun', 224, 144, 16, 32),
  sunChairRight: one('livingSun', 256, 144, 16, 32),
  lilacChairLeft: one('livingLilac', 224, 144, 16, 32),
  lilacChairRight: one('livingLilac', 256, 144, 16, 32),
  sageChairDown: one('livingSage', 128, 144, 16, 32),
  sageChairLeft: one('livingSage', 224, 144, 16, 32),
  sageChairRight: one('livingSage', 256, 144, 16, 32),
  carrel: one('own', 0, 240, 32, 36),
  studyBoard: one('own', 140, 240, 80, 28),
  waterCooler: one('own', 220, 240, 12, 30),
  nookStool: one('own', 232, 240, 16, 12),
} satisfies Record<string, Part[]>;
export type RoomItem = keyof typeof ROOM_ITEMS;
// Every piece in the furniture shop must have art here.
const SHOP_HAS_ART: Record<ShopItem, RoomItem> = Object.fromEntries(SHOP_ITEMS.map((k) => [k, k])) as { [K in ShopItem]: K };
void SHOP_HAS_ART;

/** Size of a piece of furniture (px). */
export function roomItemSize(item: RoomItem): { w: number; h: number } {
  const parts: Part[] = ROOM_ITEMS[item];
  return { w: parts.reduce((s, q) => s + q[3], 0), h: Math.max(...parts.map((q) => q[4])) };
}

/** A picture of one piece, for the shop. Null until the art has loaded. */
export function roomItemCanvas(item: RoomItem, scale: number): HTMLCanvasElement | null {
  if (!IMG.bgLiving) return null;
  const { w, h } = roomItemSize(item);
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  let dx = 0;
  for (const [src, sx, sy, pw, ph] of ROOM_ITEMS[item] as Part[]) {
    ctx.drawImage(IMG[src], sx, sy, pw, ph, dx * scale, 0, pw * scale, ph * scale);
    dx += pw;
  }
  return c;
}

function addRoomItems(scene: Phaser.Scene) {
  const W = 256;
  let x = 0;
  let y = 0;
  let rowH = 0;
  const at = {} as Record<RoomItem, [number, number, number, number]>;
  for (const [name, parts] of Object.entries(ROOM_ITEMS) as [RoomItem, Part[]][]) {
    const w = parts.reduce((s, q) => s + q[3], 0);
    const h = Math.max(...parts.map((q) => q[4]));
    if (x + w > W) {
      x = 0;
      y += rowH + 1;
      rowH = 0;
    }
    at[name] = [x, y, w, h];
    x += w + 1;
    rowH = Math.max(rowH, h);
  }
  const p = pen(W, y + rowH);
  for (const [name, parts] of Object.entries(ROOM_ITEMS) as [RoomItem, Part[]][]) {
    let dx = at[name][0];
    for (const [src, sx, sy, w, h] of parts) {
      blit(p, src, sx, sy, w, h, dx, at[name][1]);
      dx += w;
    }
  }
  const tex = scene.textures.addCanvas('room-items', p.canvas);
  if (!tex) return;
  for (const [name, r] of Object.entries(at)) tex.add(name, 0, ...r);
}

/** Walls and floors of a room, from the Bitglow floor and wall swatches. Furniture is separate (see ROOM_ITEMS). */
function drawInterior(spec: RoomSpec): Pen {
  const T = 16;
  const { cols, rows, wallRows, door, zones, partition, windows } = spec;
  const W = cols * T;
  const p = pen(W, rows * T);
  const { R } = p;
  const dark = '#3f2918';
  const trim = '#604028';
  R(0, 0, W, rows * T, dark);
  /** Repeat a swatch of the floor sheet over an area. */
  const fill = (sx: number, sy: number, sw: number, sh: number, x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y += sh) for (let x = x0; x < x0 + w; x += sw) blit(p, 'bgFloors', sx, sy, Math.min(sw, x0 + w - x), Math.min(sh, y0 + h - y), x, y);
  };
  const wallH = wallRows * T;
  const paperH = wallH - 32;
  const floorH = (rows - 1 - wallRows) * T;
  for (const z of zones) {
    const w = z.x1 - z.x0;
    // The wallpaper keeps its top edge; only its plain lower part is cut when the wall is short.
    fill(z.paper[0], z.paper[1], 64, Math.min(32, paperH), z.x0, 0, w, paperH);
    fill(z.wainscot[0], z.wainscot[1], 64, 32, z.x0, paperH, w, 32);
    // Floor swatches have a 1px border; repeat only their inside so the floor has no grid lines.
    fill(z.floor[0] + 1, z.floor[1] + 1, 62, 46, z.x0, wallH, w, floorH);
    if (z.wall === 'library') {
      for (let x = z.x0; x < z.x1; x += 8) {
        R(x, 0, 4, paperH, '#1e2840');
        R(x + 4, 0, 4, paperH, '#253252');
        R(x + 5, 0, 1, paperH, '#2c3a5e');
      }
      R(z.x0, paperH - 2, w, 2, '#a88a4c');
      R(z.x0, paperH, w, 32, '#3b2820');
      R(z.x0, paperH, w, 3, '#5a3e2e');
      R(z.x0, paperH + 3, w, 1, '#2a1c16');
      for (let x = z.x0 + 4; x < z.x1 - 20; x += 28) {
        R(x, paperH + 7, 22, 20, '#2a1c16');
        R(x + 1, paperH + 8, 20, 18, '#453024');
        R(x + 1, paperH + 8, 20, 1, '#5a3e2e');
      }
      R(z.x0, paperH + 29, w, 3, '#2a1c16');
      // A dark plank floor: long boards with staggered joints.
      for (let y = wallH, row = 0; y < wallH + floorH; y += 8, row++) {
        R(z.x0, y, w, 8, row % 2 ? '#4a3427' : '#513a2c');
        R(z.x0, y, w, 1, '#3a291f');
        for (let x = z.x0 + ((row * 23) % 48); x < z.x1; x += 48) R(x, y + 1, 1, 7, '#3a291f');
        for (let x = z.x0 + ((row * 37) % 30); x < z.x1; x += 30) R(x, y + 4, 6, 1, row % 2 ? '#523b2d' : '#5a4132');
      }
    }
    if (z.wall === 'lilac') {
      // The bedroom: soft lilac stripes with a little sprig pattern, over the pack's wainscot.
      for (let x = z.x0; x < z.x1; x += 8) {
        R(x, 0, 4, paperH, '#d9cdea');
        R(x + 4, 0, 4, paperH, '#e8def2');
      }
      for (let y = 6; y < paperH - 4; y += 12) for (let x = z.x0 + 2 + ((y / 12) % 2) * 4; x < z.x1; x += 16) R(x, y, 2, 2, '#b9a6d6');
      R(z.x0, paperH - 2, w, 2, '#c5b6e0');
    }
    if (z.wall === 'cafe') {
      for (let x = z.x0; x < z.x1; x += 8) {
        R(x, 0, 4, paperH, '#cfe6d2');
        R(x + 4, 0, 4, paperH, '#f2efd9');
      }
      R(z.x0, paperH - 2, w, 2, '#f3f2c0');
      R(z.x0, paperH, w, 32, '#b07a4a');
      R(z.x0, paperH, w, 3, '#f2efd9');
      R(z.x0, paperH + 3, w, 1, '#7a5034');
      for (let x = z.x0; x < z.x1; x += 6) R(x, paperH + 4, 1, 27, '#9a6a40');
      R(z.x0, paperH + 29, w, 3, '#7a5034');
      // A chequered floor, cream and terracotta.
      for (let y = wallH; y < wallH + floorH; y += 8)
        for (let x = z.x0; x < z.x1; x += 8) {
          const odd = ((x - z.x0) / 8 + (y - wallH) / 8) % 2 === 1;
          R(x, y, 8, 8, odd ? '#d9a38f' : '#f2e6cf');
          R(x, y, 8, 1, odd ? '#c98f7b' : '#e6d8bd');
        }
    }
  }
  // The doorway, and a soft shadow along the foot of the back wall.
  const doorZone = zones.find((z) => door * T >= z.x0 && door * T < z.x1) ?? zones[0];
  fill(doorZone.floor[0] + 1, doorZone.floor[1] + 1, 62, 46, door * T, (rows - 1) * T, T, T);
  R(T, wallH, W - 2 * T, 2, 'rgba(63,41,24,0.25)');
  // Outer walls seen from above.
  R(T - 4, 0, W - 2 * T + 8, 3, trim);
  R(T - 4, 0, 4, (rows - 1) * T + 4, trim);
  R(W - T, 0, 4, (rows - 1) * T + 4, trim);
  R(T - 4, (rows - 1) * T, (door - 1) * T + 4, 4, trim);
  R((door + 1) * T, (rows - 1) * T, W - (door + 2) * T + 4, 4, trim);
  if (partition) {
    // An inner wall: its top, and its painted end.
    const { x, end } = partition;
    R(x - 3, 0, 6, end, trim);
    R(x - 2, 2, 4, end - 2, '#8a5a36');
    R(x - 3, end, 6, 10, '#d9a25b');
    R(x - 3, end + 10, 6, 1, trim);
  }
  // Window frames and sills.
  for (const [x, y] of windows) {
    R(x, y, 24, 18, trim);
    R(x - 2, y + 17, 28, 3, '#d9a25b');
    R(x - 2, y + 20, 28, 1, trim);
  }
  return p;
}
function drawWindows(): Pen {
  const p = pen(20 * 3, 14);
  const { R, C } = p;
  [SL.sky, SL.pink, SL.night].forEach((sky, i) => {
    const x = i * 20;
    R(x, 0, 20, 14, sky);
    if (i === 2) {
      R(x + 3, 2, 1, 1, '#ffffff');
      R(x + 15, 9, 1, 1, '#ffffff');
      C(x + 14, 3, 2, SL.lit);
    }
    if (i === 0) R(x + 2, 9, 6, 2, '#ffffff');
    R(x + 9, 0, 2, 14, SL.outline);
    R(x, 6, 20, 1, SL.outline);
  });
  return p;
}

/** The study desk: the Sprout Lands table, stretched to three tiles, with a book and a candle. */
function drawDesk(): Pen {
  const p = pen(48, 24);
  const y = 8;
  blit(p, 'furniture', 48, 48, 6, 16, 0, y);
  for (let x = 6; x < 42; x += 4) blit(p, 'furniture', 54, 48, 4, 16, x, y);
  blit(p, 'furniture', 58, 48, 6, 16, 42, y);
  const { R } = p;
  R(17, 4, 14, 7, SL.outline);
  R(18, 5, 6, 5, SL.paper);
  R(24, 5, 6, 5, SL.paper);
  R(19, 7, 4, 1, SL.woodMid);
  R(25, 7, 4, 1, SL.woodMid);
  R(38, 3, 4, 8, SL.outline);
  R(39, 4, 2, 6, SL.cream);
  R(39, 1, 2, 2, '#ffcf5a');
  R(4, 5, 7, 6, SL.outline);
  R(5, 6, 5, 4, SL.rose);
  R(5, 1, 2, 5, SL.leaf);
  R(8, 0, 2, 6, SL.leafLight);
  return p;
}

/** A big rug for the long table: muted red with a gold border. */
function drawLongRug(): Pen {
  const w = 152;
  const h = 84;
  const p = pen(w, h);
  const { R } = p;
  R(0, 0, w, h, '#3a1c1a');
  R(1, 1, w - 2, h - 2, '#7a3a32');
  R(4, 4, w - 8, h - 8, '#a8884a');
  R(5, 5, w - 10, h - 10, '#6a2e2a');
  R(9, 9, w - 18, h - 18, '#a8884a');
  R(10, 10, w - 20, h - 20, '#7a3a32');
  for (let x = 14; x < w - 14; x += 6) {
    R(x, 2, 2, 1, '#a8884a');
    R(x, h - 3, 2, 1, '#a8884a');
  }
  return p;
}

function drawSmall(): Record<string, Pen> {
  const px = pen(2, 2);
  px.R(0, 0, 2, 2, '#ffffff');
  const heart = pen(5, 4);
  heart.R(0, 0, 2, 1, '#ffffff');
  heart.R(3, 0, 2, 1, '#ffffff');
  heart.R(0, 1, 5, 1, '#ffffff');
  heart.R(1, 2, 3, 1, '#ffffff');
  heart.R(2, 3, 1, 1, '#ffffff');
  const chair = pen(12, 10);
  chair.R(0, 0, 12, 8, SL.outline);
  chair.R(1, 1, 10, 6, SL.wood);
  chair.R(1, 1, 10, 1, SL.woodLight);
  chair.R(1, 8, 2, 2, SL.outline);
  chair.R(9, 8, 2, 2, SL.outline);
  const chairBack = pen(12, 6);
  chairBack.R(0, 0, 12, 6, SL.outline);
  chairBack.R(1, 1, 10, 4, SL.woodMid);
  chairBack.R(1, 1, 10, 1, SL.woodLight);
  const sparkle = pen(3, 1);
  sparkle.R(0, 0, 3, 1, '#d6f1cd');
  return { px, heart, chair, chairBack, sparkle };
}


// ---------- Town life: props and small moving things ----------

/** Props cut from Sprout Lands' grass biome, one per 16x32 frame (bottom-aligned). */
export const PROP = { mushrooms: 0, mushroom: 1, violet: 2, violets: 3, pebble: 4, rock: 5, stumpSmall: 6, stump: 7, log: 8, sunflower: 9, poplar: 10 } as const;
function drawProps(): Pen {
  const cells: [number, number, number][] = [
    [5, 0, 1], [6, 0, 1], [7, 0, 1], [8, 0, 1], [7, 1, 1], [8, 1, 1], [3, 2, 1], [4, 2, 1], [5, 2, 1], [8, 2, 2], [0, 0, 2],
  ];
  const p = pen(cells.length * 16, 32);
  cells.forEach(([c, r, h], i) => blit(p, 'biom', c * 16, r * 16, 16, h * 16, i * 16, 32 - h * 16));
  return p;
}

/** A market stall: a striped awning on posts over a counter of crates. Frames: 0 fruit, 1 flowers, 2 bread. */
function drawStalls(): Pen {
  const W = 32;
  const p = pen(W * 3, 32);
  const goods = [
    ['#d9544f', '#eae178', '#8db15d'],
    ['#d99a9a', '#bd757e', '#f3f2c0'],
    ['#d79e61', '#ba7c54', '#f3e5c2'],
  ];
  const stripes = [['#d97f8a', '#fbf3df'], ['#7ba6b4', '#fbf3df'], ['#e0a656', '#fbf3df']];
  for (let i = 0; i < 3; i++)
    p.at(i * W, 0, () => {
      // Posts.
      p.R(3, 8, 2, 20, SL.outline);
      p.R(27, 8, 2, 20, SL.outline);
      // Counter of crates.
      p.R(1, 19, 30, 11, SL.outline);
      p.R(2, 20, 28, 9, SL.wood);
      p.R(2, 20, 28, 1, SL.woodLight);
      for (let x = 2; x < 30; x += 7) p.R(x + 6, 20, 1, 9, SL.woodDark);
      // Goods heaped on top.
      for (let x = 3; x < 29; x += 3) {
        p.R(x, 17 - (x % 2), 3, 3, SL.outline);
        p.R(x, 17 - (x % 2), 2, 2, goods[i][(x / 3) % 3 | 0]);
      }
      // Awning with a scalloped edge.
      p.R(0, 2, 32, 8, SL.outline);
      for (let x = 1; x < 31; x += 4) p.R(x, 3, 4, 6, stripes[i][(x / 4) % 2 | 0]);
      for (let x = 1; x < 31; x += 4) p.R(x + 1, 9, 2, 1, stripes[i][(x / 4) % 2 | 0]);
      p.R(1, 3, 30, 1, '#ffffff33');
    });
  return p;
}

/** A wooden planter box of flowers (16x14). */
function drawPlanter(): Pen {
  const p = pen(16, 14);
  p.R(1, 6, 14, 8, SL.outline);
  p.R(2, 7, 12, 6, SL.woodMid);
  p.R(2, 7, 12, 1, SL.woodLight);
  p.R(3, 3, 10, 4, SL.leafDark);
  const c = ['#d9544f', '#eae178', '#d99a9a', '#f3f2c0', '#9a7fd1'];
  for (let i = 0; i < 5; i++) p.R(3 + i * 2, 2 + (i % 2), 2, 2, c[i]);
  return p;
}

/** A duck swimming (2 frames, 11x8), facing right. */
function drawDuck(): Pen {
  const p = pen(22, 8);
  for (let f = 0; f < 2; f++)
    p.at(f * 11, 0, () => {
      p.R(1, 3, 8, 4, SL.outline);
      p.R(2, 4, 6, 2, '#f7f3e3');
      p.R(6, 0, 4, 4, SL.outline);
      p.R(7, 1, 2, 2, '#4f8a5c');
      p.R(10, 2, 1, 1, '#e8a33d');
      p.R(2, 6 + f * 0, 7, 1, '#a9d6e5');
      if (f) p.R(0, 4, 1, 1, '#a9d6e5');
    });
  return p;
}

/** A butterfly (2 frames, 5x4): wings open and closed. White, tinted per butterfly. */
function drawButterfly(): Pen {
  const p = pen(10, 4);
  p.R(0, 0, 2, 2, '#ffffff');
  p.R(3, 0, 2, 2, '#ffffff');
  p.R(0, 2, 2, 1, '#ffffff');
  p.R(3, 2, 2, 1, '#ffffff');
  p.R(2, 1, 1, 3, SL.outline);
  p.R(6, 1, 1, 2, '#ffffff');
  p.R(8, 1, 1, 2, '#ffffff');
  p.R(7, 1, 1, 3, SL.outline);
  return p;
}

/** A bird in flight (2 frames, 7x4): wings up and down. */
function drawBird(): Pen {
  const p = pen(14, 4);
  p.R(0, 0, 1, 1, SL.outline);
  p.R(1, 1, 2, 1, SL.outline);
  p.R(3, 2, 1, 1, SL.outline);
  p.R(4, 1, 2, 1, SL.outline);
  p.R(6, 0, 1, 1, SL.outline);
  p.R(7, 2, 2, 1, SL.outline);
  p.R(9, 3, 1, 1, SL.outline);
  p.R(10, 2, 1, 1, SL.outline);
  p.R(11, 3, 1, 1, SL.outline);
  p.R(12, 2, 2, 1, SL.outline);
  return p;
}

/** A soft cloud shadow (96x48), drawn as stacked ellipses; the scene sets its alpha. */
function drawCloudShadow(): Pen {
  const p = pen(96, 48);
  const blobs: [number, number, number][] = [[30, 26, 18], [50, 20, 22], [70, 27, 17], [44, 32, 16], [60, 33, 14]];
  for (const [x, y, r] of blobs) p.C(x, y, r, '#1d2a3a');
  return p;
}

/** A ring of ripples (2 frames, 12x6) for fish in the pond. */
function drawRipple(): Pen {
  const p = pen(24, 6);
  p.R(4, 0, 4, 1, '#e6f6f8');
  p.R(2, 1, 2, 1, '#e6f6f8');
  p.R(8, 1, 2, 1, '#e6f6f8');
  p.R(4, 2, 4, 1, '#e6f6f8');
  p.R(14, 0, 8, 1, '#e6f6f8');
  p.R(12, 1, 2, 4, '#e6f6f8');
  p.R(22, 1, 2, 4, '#e6f6f8');
  p.R(14, 5, 8, 1, '#e6f6f8');
  return p;
}


/** Builds every texture and animation the game uses. Call after preloadArt has finished loading. */
export function generateArt(scene: Phaser.Scene) {
  if (scene.textures.exists('tiles')) return;
  IMG = Object.fromEntries(Object.keys(SOURCES).map((k) => [k, scene.textures.get(`src:${k}`).getSourceImage() as CanvasImageSource])) as Record<Src, CanvasImageSource>;
  IMG.own = drawOwnFurniture().canvas;
  for (const [k, t] of Object.entries(TINTS) as [Tinted, readonly [number, number, number]][]) IMG[k] = tinted(IMG.bgLiving as HTMLImageElement, t);

  scene.textures.addCanvas('tiles', drawTiles().canvas);
  addSheet(scene, 'water', drawWater(), 16, 16);
  addSheet(scene, 'pip', drawPip(), PIP.w, PIP.h);
  const moss = drawMoss();
  addSheet(scene, 'moss', moss.p, moss.w, moss.h);
  addSheet(scene, 'plot', drawPlots(), PLOT.w, PLOT.h);
  addSheet(scene, 'flower', drawDecor(), 16, 16);
  addSheet(scene, 'window', drawWindows(), 20, 14);
  addSheet(scene, 'rock', drawRocks(), 16, 16);
  scene.textures.addCanvas('tree', drawTree(false).canvas);
  scene.textures.addCanvas('tree-fruit', drawTree(true).canvas);
  scene.textures.addCanvas('house', drawBuilding(HOUSE_ART, false).canvas);
  scene.textures.addCanvas('house-lit', drawBuilding(HOUSE_ART, true).canvas);
  scene.textures.addCanvas('library', drawBuilding(LIBRARY_ART, false).canvas);
  scene.textures.addCanvas('library-lit', drawBuilding(LIBRARY_ART, true).canvas);
  COTTAGE_STYLES.forEach((style, i) => {
    scene.textures.addCanvas(`cottage-${i}`, drawBuilding(style, false).canvas);
    scene.textures.addCanvas(`cottage-${i}-lit`, drawBuilding(style, true).canvas);
  });
  scene.textures.addCanvas('cafe', drawBuilding(CAFE_ART, false).canvas);
  scene.textures.addCanvas('cafe-lit', drawBuilding(CAFE_ART, true).canvas);
  scene.textures.addCanvas('hub', drawBuilding(HUB_ART, false).canvas);
  scene.textures.addCanvas('hub-lit', drawBuilding(HUB_ART, true).canvas);
  scene.textures.addCanvas('fountain', drawFountain().canvas);
  scene.textures.addCanvas('fountain-dry', drawFountain(true).canvas);
  addSheet(scene, 'mailbox', drawMailbox(), 12, 18);
  scene.textures.addCanvas('noticeboard', drawNoticeboard().canvas);
  addSheet(scene, 'fences', sheet('fences', 64, 64), 16, 16);
  addSheet(scene, 'crops', drawCrops(), 16, 16);
  addSheet(scene, 'bush', drawBushes(), 16, 16);
  addSheet(scene, 'bridge', drawBridge(), 16, 16);
  addSheet(scene, 'pond', drawPondProps(), 16, 16);
  addSheet(scene, 'lamp', drawLamp(), 10, 30);
  addSheet(scene, 'chicken', sheet('chicken', 64, 32), 16, 16);
  addSheet(scene, 'cow', sheet('cow', 96, 64), 32, 32);
  const bench = drawBench();
  scene.textures.addCanvas('bench', bench.seat.canvas);
  scene.textures.addCanvas('bench-back', bench.back.canvas);
  scene.textures.addCanvas('picnic', drawPicnic().canvas);
  scene.textures.addCanvas('picnic-4', drawPicnic(4).canvas);
  scene.textures.addCanvas('picnic-6', drawPicnic(6).canvas);
  scene.textures.addCanvas('fountain-plaza', drawFountainPlaza().canvas);
  scene.textures.addCanvas('coop', sheet('coop', 48, 48).canvas);
  scene.textures.addCanvas('sign', drawSign().canvas);
  scene.textures.addCanvas('fence', drawFence().canvas);
  scene.textures.addCanvas('glow', drawGlow().canvas);
  scene.textures.addCanvas('wisp', drawWisp().canvas);
  scene.textures.addCanvas('backdrop', drawBackdrop().canvas);
  scene.textures.addCanvas('dimmer', drawDimmer().canvas);
  scene.textures.addCanvas('house-room', drawInterior(HOUSE_ROOM).canvas);
  scene.textures.addCanvas('library-room', drawInterior(LIBRARY_ROOM).canvas);
  scene.textures.addCanvas('town-library-room', drawInterior(TOWN_LIBRARY_ROOM).canvas);
  scene.textures.addCanvas('cafe-room', drawInterior(CAFE_ROOM).canvas);
  scene.textures.addCanvas('hub-room', drawInterior(HUB_ROOM).canvas);
  addRoomItems(scene);
  scene.textures.addCanvas('desk', drawDesk().canvas);
  scene.textures.addCanvas('rug-long', drawLongRug().canvas);
  for (const [key, p] of Object.entries(drawSmall())) scene.textures.addCanvas(key, p.canvas);
  addSheet(scene, 'props', drawProps(), 16, 32);
  addSheet(scene, 'stall', drawStalls(), 32, 32);
  scene.textures.addCanvas('planter', drawPlanter().canvas);
  addSheet(scene, 'duck', drawDuck(), 11, 8);
  addSheet(scene, 'butterfly', drawButterfly(), 5, 4);
  addSheet(scene, 'bird', drawBird(), 7, 4);
  scene.textures.addCanvas('cloud-shadow', drawCloudShadow().canvas);
  addSheet(scene, 'ripple', drawRipple(), 12, 6);
  addGardenArt(scene);
  addCornerArt(scene);

  const a = scene.anims;
  for (let tier = 0; tier < 3; tier++) {
    const f = (i: number) => ({ key: 'pip', frame: tier * PIP.perTier + i });
    a.create({ key: `pip-idle-${tier}`, frames: [f(0), f(0), f(0), f(1)], frameRate: 3, repeat: -1 });
    a.create({ key: `pip-walk-${tier}`, frames: [f(2), f(3)], frameRate: 10, repeat: -1 });
    a.create({ key: `pip-sit-${tier}`, frames: [f(4)], frameRate: 1 });
  }
  a.create({ key: 'moss-bounce', frames: [0, 1, 2, 3].map((i) => ({ key: 'moss', frame: i })), frameRate: 6, repeat: -1 });
  a.create({ key: 'hen-idle', frames: [0, 1].map((i) => ({ key: 'chicken', frame: i })), frameRate: 2, repeat: -1 });
  a.create({ key: 'hen-walk', frames: [4, 5, 6, 7].map((i) => ({ key: 'chicken', frame: i })), frameRate: 8, repeat: -1 });
  a.create({ key: 'cow-idle', frames: [0, 1, 2].map((i) => ({ key: 'cow', frame: i })), frameRate: 2, repeat: -1 });
  a.create({ key: 'cow-walk', frames: [3, 4].map((i) => ({ key: 'cow', frame: i })), frameRate: 4, repeat: -1 });  a.create({ key: 'duck-swim', frames: [0, 1].map((i) => ({ key: 'duck', frame: i })), frameRate: 2, repeat: -1 });
  a.create({ key: 'butterfly-flap', frames: [0, 1].map((i) => ({ key: 'butterfly', frame: i })), frameRate: 8, repeat: -1 });
  a.create({ key: 'bird-flap', frames: [0, 1].map((i) => ({ key: 'bird', frame: i })), frameRate: 6, repeat: -1 });
  a.create({ key: 'rock-bob', frames: [0, 1, 2, 3, 4, 5].map((i) => ({ key: 'rock', frame: i })), frameRate: 5, repeat: -1 });
}
