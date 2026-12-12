// The player characters: the four modern characters from LimeZu's Modern Interiors (free version, non-commercial),
// with hair and top colours we recolour ourselves. Pure data and pixel helpers, shared by Phaser and React.

type Ramp = readonly [string, string, string, string];

/** Base characters, with the exact colours of their hair and their top (shirt or jacket). */
export const BASES = {
  amelia: { label: 'Amelia', hair: ['#ba8d5e', '#957350', '#8d7051', '#8a6552'], top: ['#b95d72', '#a85377'] },
  alex: { label: 'Alex', hair: ['#ba8d5e', '#957350', '#8d7051', '#8a6552'], top: ['#ae4a52', '#a2394b', '#6f494d', '#5a444a'] },
  adam: { label: 'Adam', hair: ['#959d58', '#687253', '#5f694a', '#5d6043'], top: ['#9f74a8', '#805e8e'] },
  bob: { label: 'Bob', hair: ['#716b6e', '#5d585f', '#555157'], top: ['#6c6e85', '#565972'] },
} as const;
export type Base = keyof typeof BASES;
export const BASE_IDS = Object.keys(BASES) as Base[];

/** Colour ramps, light to dark. 'orig' keeps the artist's colours. */
export const HAIR = {
  orig: null,
  brown: ['#ba8d5e', '#957350', '#8a6552', '#6f5446'],
  black: ['#5d585f', '#48444f', '#3d3a45', '#312f39'],
  blonde: ['#f2d58a', '#e0b866', '#c99a4e', '#a87c3e'],
  ginger: ['#e39056', '#c96f3e', '#ad5734', '#8a4430'],
  pink: ['#f2a7c3', '#dd86a6', '#c26a8c', '#9e5272'],
  lilac: ['#c8a8e8', '#a888d0', '#8a6ab0', '#6c528c'],
  blue: ['#8fb8e8', '#6c97d0', '#5277b0', '#3f5c8c'],
  grey: ['#d8d4dc', '#b8b2c0', '#9a94a4', '#7c7688'],
} as const satisfies Record<string, Ramp | null>;
export const TOP = {
  orig: null,
  red: ['#e06a6a', '#c84c55', '#a83a48', '#7e2e3c'],
  pink: ['#f5b0c8', '#e48aa8', '#c86a8a', '#a0526e'],
  yellow: ['#f5dd7a', '#e8c05a', '#cf9f42', '#a87c36'],
  green: ['#9cd07a', '#78b05c', '#5a8f4a', '#456e3c'],
  blue: ['#8ab4e8', '#6690d0', '#4c70b0', '#3a548a'],
  purple: ['#b892d8', '#9874bc', '#7a5a9c', '#5e4478'],
  white: ['#f4f0f6', '#dcd6e4', '#c2b8d5', '#a49ab8'],
  black: ['#6a6c82', '#585a70', '#4a4c60', '#3e3f52'],
} as const satisfies Record<string, Ramp | null>;
export type Hair = keyof typeof HAIR;
export type Top = keyof typeof TOP;
export const HAIR_IDS = Object.keys(HAIR) as Hair[];
export const TOP_IDS = Object.keys(TOP) as Top[];

export interface Look {
  base: Base;
  hair: Hair;
  top: Top;
}

/** Until a player picks a look: two different characters so you can tell each other apart. */
export const DEFAULT_LOOK: Record<'one' | 'two', Look> = {
  one: { base: 'amelia', hair: 'orig', top: 'orig' },
  two: { base: 'alex', hair: 'orig', top: 'orig' },
};

export const lookName = (l: Look) => `${l.base}_${l.hair}_${l.top}`;
const SHEETS = ['idle', 'run', 'sit', 'sit2'] as const;
export type SheetName = (typeof SHEETS)[number];
/** The pack's sheets for one character: idle, run, and two sitting sheets (side chair, side sofa). */
export const baseUrls = (root: string, b: Base) => Object.fromEntries(SHEETS.map((s) => [s, `${root}art/people/${b}_${s}.png`])) as Record<SheetName, string>;

/** Checks data from storage or the network before using it. */
export function isLook(x: unknown): x is Look {
  const l = x as Look | null;
  return !!l && typeof l === 'object' && l.base in BASES && l.hair in HAIR && l.top in TOP;
}

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
export const randomLook = (): Look => ({ base: pick(BASE_IDS), hair: pick(HAIR_IDS), top: pick(TOP_IDS) });

/** A swatch colour for the picker: the middle of the ramp, or the base's own colour for 'orig'. */
export const swatch = (ramp: Ramp | null, own: readonly string[]) => (ramp ? ramp[1] : own[Math.min(1, own.length - 1)]);

/**
 * Sheet layout we build: 16x32 frames, 24 per row.
 * Row 0: idle, row 1: walk; each row has 6 frames for right, up, left, down in that order (the pack's order).
 * Row 2: frame 48 'sitting' at a desk (seen from behind, lowered so the chair back covers the legs);
 * frames 49..54 sitting facing front (made from the idle-down frames: body lowered 2px, legs folded away);
 * frame 61 lying in bed (head and shoulders only).
 * Rows 3 and 4 hold 32x32 frames (the pack's sit and sit2 sheets, 12 each: 6 facing right, then 6 left),
 * added as named frames 'wide0'..'wide23'.
 */
export const PERSON = { w: 16, h: 32, cols: 24, rows: 5, gridRows: 3, sit: 48, front: 49, lie: 61, wide: 32, top: 9 } as const;

/** Ways to sit (and lie). Facing is the way the person looks: chairR sits on a chair facing right. */
export const SEAT_POSES = ['desk', 'front', 'chairR', 'chairL', 'sofaR', 'sofaL', 'lie'] as const;
export type SeatPose = (typeof SEAT_POSES)[number];
export const isSeatPose = (v: unknown): v is SeatPose => typeof v === 'string' && (SEAT_POSES as readonly string[]).includes(v);
const WIDE_START: Partial<Record<SeatPose, number>> = { chairR: 0, chairL: 6, sofaR: 12, sofaL: 18 };
/** The frames of a sitting pose: one still frame, or a gentle 6-frame loop. */
export function seatFrames(pose: SeatPose): (number | string)[] {
  if (pose === 'desk') return [PERSON.sit];
  if (pose === 'lie') return [PERSON.lie];
  if (pose === 'front') return Array.from({ length: 6 }, (_, i) => PERSON.front + i);
  return Array.from({ length: 6 }, (_, i) => `wide${WIDE_START[pose]! + i}`);
}
export type Dir = 'down' | 'left' | 'right' | 'up';
const DIR_OFFSET: Record<Dir, number> = { right: 0, up: 6, left: 12, down: 18 };
export const personFrames = (kind: 'idle' | 'walk', dir: Dir) =>
  Array.from({ length: 6 }, (_, i) => (kind === 'idle' ? 0 : PERSON.cols) + DIR_OFFSET[dir] + i);

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const key = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

/** Maps a group of source colours (light to dark) onto a 4-shade ramp, keeping the middle shades for small groups. */
function rampMap(from: readonly string[], ramp: Ramp, out: Map<number, number[]>) {
  const start = Math.floor((ramp.length - from.length) / 2);
  from.forEach((c, i) => {
    const idx = from.length >= ramp.length ? Math.round((i * (ramp.length - 1)) / (from.length - 1)) : start + i;
    const [r, g, b] = hex(c);
    out.set(key(r, g, b), hex(ramp[Math.max(0, Math.min(ramp.length - 1, idx))]));
  });
}

/** Recolours hair and top in place (RGBA pixels of a sheet of the given base). */
export function recolorLook(data: Uint8ClampedArray, look: Look) {
  const map = new Map<number, number[]>();
  const base = BASES[look.base];
  const hair = HAIR[look.hair];
  const top = TOP[look.top];
  if (hair) rampMap(base.hair, hair, map);
  if (top) rampMap(base.top, top, map);
  if (!map.size) return;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const to = map.get(key(data[i], data[i + 1], data[i + 2]));
    if (to) [data[i], data[i + 1], data[i + 2]] = to;
  }
}

// ---------- LPC characters (the art experiment; see src/game/art/people.ts) ----------

/** The LPC sheet of a base character (built by scripts/build-lpc.py): four 256px layer bands, 64x64 frames. */
export const LPC = { frame: 64, band: 256, idleX: 0, walkX: 128, sitX: 704, layers: { skin: 0, legs: 1, top: 2, hair: 3 } } as const;
/** LPC rows are up, left, down, right. */
export const LPC_ROW: Record<Dir, number> = { up: 0, left: 1, down: 2, right: 3 };
/** Each base's own colours in LPC, used for 'orig': hair, top and trousers. */
const LPC_OWN: Record<Base, { hair: Ramp; top: Ramp; legs: Ramp }> = {
  amelia: { hair: HAIR.brown, top: ['#f2c2cf', '#dd9cb0', '#b97a92', '#8c5a70'], legs: ['#8ea6d6', '#6f86b8', '#566a96', '#3f4e72'] },
  alex: { hair: ['#9a6b45', '#7c5236', '#623f2b', '#4a2f22'], top: TOP.red, legs: ['#7a7f96', '#5f6378', '#4a4d60', '#383a4a'] },
  adam: { hair: ['#a3ad66', '#808a4f', '#646d3e', '#4b5230'], top: TOP.purple, legs: ['#a68a6a', '#86704f', '#6a573c', '#4e402c'] },
  bob: { hair: HAIR.black, top: ['#8f93b0', '#6f7392', '#575a76', '#43455c'], legs: ['#6b6b6b', '#555555', '#424242', '#323232'] },
};

/**
 * Tints one LPC layer in place onto a 4-shade ramp: its distinct colours are ranked by brightness and spread over the
 * ramp, light to dark; the darkest (the outline) goes darker still, so the outline stays an outline.
 */
export function tintLayer(data: Uint8ClampedArray, ramp: Ramp) {
  const lum = (k: number) => 0.3 * (k >> 16) + 0.59 * ((k >> 8) & 255) + 0.11 * (k & 255);
  const seen = new Set<number>();
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) seen.add(key(data[i], data[i + 1], data[i + 2]));
  const colours = [...seen].sort((a, b) => lum(b) - lum(a));
  if (!colours.length) return;
  const map = new Map<number, number[]>();
  const outline = lum(colours[colours.length - 1]) < 60 ? colours.pop()! : null;
  colours.forEach((c, i) => map.set(c, hex(ramp[colours.length < 2 ? 1 : Math.round((i * (ramp.length - 1)) / (colours.length - 1))])));
  if (outline !== null) map.set(outline, hex(ramp[ramp.length - 1]).map((v) => Math.round(v * 0.55)));
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const to = map.get(key(data[i], data[i + 1], data[i + 2]));
    if (to) [data[i], data[i + 1], data[i + 2]] = to;
  }
}

/** The ramps an LPC look is drawn with: the chosen colours, or the base's own for 'orig'. */
export function lpcRamps(look: Look): { hair: Ramp; top: Ramp; legs: Ramp } {
  const own = LPC_OWN[look.base];
  return { hair: HAIR[look.hair] ?? own.hair, top: TOP[look.top] ?? own.top, legs: own.legs };
}
