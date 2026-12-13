// Starwatch Hill's sky: where each star sits and how big it is. Shared by the sky over the hill and the telescope.

function hash2(s: string): [number, number] {
  let a = 17;
  let b = 3;
  for (const c of s) {
    a = (a * 31 + c.charCodeAt(0)) % 100003;
    b = (b * 37 + c.charCodeAt(0)) % 100019;
  }
  return [(a % 1000) / 1000, (b % 1000) / 1000];
}

/** Where a star sits in a w x h sky. Each person's stars gather in a stretch of sky of their own (their
 *  constellation): person `slot` of `count`, left to right, at a height of their own. Each star keeps its place. */
export function starSpot(star: { id: string; uid: string }, w: number, h: number, slot = 0, count = 1) {
  const cw = Math.max(40, Math.min(80, (w - 16) / Math.max(1, count)));
  const ch = Math.min(50, h * 0.35);
  const [, ay] = hash2(star.uid);
  const [ox, oy] = hash2(star.id);
  const left = 8 + (count > 1 ? (slot / (count - 1)) * (w - 16 - cw) : (w - 16 - cw) / 2);
  return { x: left + ox * cw, y: 8 + ay * (h - ch - 16) + oy * ch };
}

/** A star's size, 0 to 2: longer sessions are bigger stars. */
export const starSize = (min: number) => (min >= 60 ? 2 : min >= 25 ? 1 : 0);
