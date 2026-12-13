// Furniture you can buy with coins and place in our house. Pure data and maths: the art lives in
// src/game/art/generate.ts under the same names, and the house scene draws and places the pieces.

/** floor: stands on the floor and blocks walking at its base. rug: lies flat, walk over it. wall: hangs on the back wall. */
export type HomeKind = 'floor' | 'rug' | 'wall';
export const HOME_CATEGORIES = ['Plants', 'Lights', 'Seating', 'Tables and storage', 'Rugs', 'On the walls'] as const;
export type HomeCategory = (typeof HOME_CATEGORIES)[number];

export interface CatalogueEntry {
  name: string;
  price: number;
  kind: HomeKind;
  category: HomeCategory;
}

const floor = (name: string, price: number, category: HomeCategory): CatalogueEntry => ({ name, price, kind: 'floor', category });
const rug = (name: string, price: number): CatalogueEntry => ({ name, price, kind: 'rug', category: 'Rugs' });
const wall = (name: string, price: number): CatalogueEntry => ({ name, price, kind: 'wall', category: 'On the walls' });

/** Prices are in coins. A completed 25-minute session earns about 7. */
export const CATALOGUE = {
  plant: floor('Leafy plant', 6, 'Plants'),
  plantRound: floor('Round plant', 6, 'Plants'),
  plantTall: floor('Fern', 6, 'Plants'),
  bushPlant: floor('Little tree', 8, 'Plants'),
  palm: floor('Palm', 10, 'Plants'),
  floorLamp: floor('Tripod lamp', 12, 'Lights'),
  floorLampTall: floor('Floor lamp', 12, 'Lights'),
  armchair: floor('Cream armchair', 20, 'Seating'),
  armchairGrey: floor('Grey armchair', 20, 'Seating'),
  stool: floor('Stool', 5, 'Seating'),
  sofa: floor('Cream sofa', 35, 'Seating'),
  sofaGrey: floor('Grey sofa', 35, 'Seating'),
  roundTable: floor('Round table', 15, 'Tables and storage'),
  bookcase: floor('Bookcase', 18, 'Tables and storage'),
  dresser: floor('Chest of drawers', 25, 'Tables and storage'),
  vanity: floor('Dressing table', 25, 'Tables and storage'),
  mirror: floor('Tall mirror', 12, 'Tables and storage'),
  globe: floor('Globe', 15, 'Tables and storage'),
  rugRound: rug('Round rug', 12),
  rugRunner: rug('Runner', 12),
  rugCream: rug('Cream rug', 15),
  rugRed: rug('Red rug', 15),
  rugBlue: rug('Blue rug', 18),
  rugOval: rug('Oval rug', 18),
  rugGold: rug('Gold rug', 20),
  clock: wall('Clock', 10),
  fairyLights: wall('Fairy lights', 10),
  paintingHills: wall('Hills painting', 12),
  paintingCity: wall('City painting', 12),
  painting: wall('Sunset painting', 15),
  worldMap: wall('World map', 15),
} as const satisfies Record<string, CatalogueEntry>;

export type ShopItem = keyof typeof CATALOGUE;
export const SHOP_ITEMS = Object.keys(CATALOGUE) as ShopItem[];
/** Keeps the shared house (and its Firebase copy) small. */
export const MAX_HOME_ITEMS = 60;

/** A piece we own. Not placed means it is put away, ready to place again. Positions are the sprite's top-left (px). */
export interface HomeItem {
  id: string;
  item: ShopItem;
  x: number;
  y: number;
  placed: boolean;
}

/** The town's show home: the house as it comes, with a few things from the catalogue to show what it can look like. */
export const SHOW_HOME: HomeItem[] = (
  [
    ['fairyLights', 232, 6],
    ['paintingHills', 150, 14],
    ['worldMap', 312, 0],
    ['globe', 252, 172],
    ['rugCream', 300, 184],
  ] as [ShopItem, number, number][]
).map(([item, x, y], i) => ({ id: `show-${i}`, item, x, y, placed: true }));

const isShopItem = (v: unknown): v is ShopItem => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CATALOGUE, v);

function isHomeItem(v: unknown): v is HomeItem {
  const o = v as HomeItem | null;
  return (
    !!o &&
    typeof o === 'object' &&
    typeof o.id === 'string' &&
    /^[a-z0-9]{1,32}$/.test(o.id) &&
    isShopItem(o.item) &&
    Number.isFinite(o.x) &&
    Number.isFinite(o.y) &&
    typeof o.placed === 'boolean'
  );
}

/** Keeps only well-formed pieces, at most MAX_HOME_ITEMS, from a save or from the shared copy. */
export function cleanHome(v: unknown): HomeItem[] {
  const list = Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [];
  return list
    .filter(isHomeItem)
    .slice(0, MAX_HOME_ITEMS)
    .map((o) => ({ id: o.id, item: o.item, x: Math.round(o.x), y: Math.round(o.y), placed: o.placed }));
}

export function canBuy(coins: number, item: ShopItem, owned: number): 'ok' | 'no-coins' | 'full' {
  if (owned >= MAX_HOME_ITEMS) return 'full';
  return coins >= CATALOGUE[item].price ? 'ok' : 'no-coins';
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inside = (a: Rect, outer: Rect) => a.x >= outer.x && a.y >= outer.y && a.x + a.w <= outer.x + outer.w && a.y + a.h <= outer.y + outer.h;
/** Positions snap to a 4px grid, so pieces line up easily. */
export const snap = (v: number, step = 4) => Math.round(v / step) * step;

/** The part of a standing piece you cannot walk through: a band along its base. Rugs and wall pieces block nothing. */
export function footprint(kind: HomeKind, r: Rect): Rect | null {
  if (kind !== 'floor') return null;
  const depth = Math.min(14, Math.max(6, Math.round(r.h * 0.35)));
  return { x: r.x + 1, y: r.y + r.h - depth, w: Math.max(2, r.w - 2), h: depth };
}

/** Where pieces may go in a room: the walkable floor, and the band of back wall pictures hang on. */
export interface PlaceArea {
  floor: Rect;
  wall: Rect;
}

/**
 * Whether a piece fits at r (its full sprite rect). Standing pieces need their base on the floor and clear of
 * `blocked` (walls, other furniture, the doorway, people). Rugs just need to lie on the floor. Wall pieces must
 * hang inside the wall band, clear of `wallBlocked` (windows, other pictures).
 */
export function canPlace(kind: HomeKind, r: Rect, area: PlaceArea, blocked: Rect[], wallBlocked: Rect[]): boolean {
  if (kind === 'wall') return inside(r, area.wall) && !wallBlocked.some((b) => overlaps(r, b));
  if (kind === 'rug') return inside(r, area.floor);
  const f = footprint(kind, r)!;
  return inside(f, area.floor) && !blocked.some((b) => overlaps(f, b));
}
