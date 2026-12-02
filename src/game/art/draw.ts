// Tiny pixel-drawing helpers used to generate placeholder art at boot.
// Every texture made here can later be replaced by a PNG from a CC0 art pack with the same key and frame layout.

export interface Pen {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Filled rectangle. */
  R(x: number, y: number, w: number, h: number, color: string): void;
  /** Filled pixel circle. */
  C(cx: number, cy: number, r: number, color: string): void;
  /** Run drawing with the origin moved (and optionally mirrored). */
  at(x: number, y: number, fn: () => void, flip?: boolean): void;
}

export function pen(w: number, h: number): Pen {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const R = (x: number, y: number, rw: number, rh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
  };
  const C = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color;
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy + r * 0.8)));
      ctx.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
    }
  };
  const at = (x: number, y: number, fn: () => void, flip = false) => {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    fn();
    ctx.restore();
  };
  return { canvas, ctx, R, C, at };
}

/** Deterministic 0..1 hash for tile variation. */
export function hash(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const PAL = {
  ink: '#2b1d17',
  wood: '#7a4b2f',
  woodLight: '#93603d',
  woodDark: '#6e4630',
  plank: '#b98657',
  cream: '#f3e2c0',
  parchment: '#fff4dc',
  grass: '#74c25c',
  grassDark: '#5ead4b',
  grassLight: '#94d877',
  leafDark: '#2e7a45',
  leaf: '#3f9a57',
  leafLight: '#6cc06b',
  sand: '#ecd59f',
  water: '#3f8fb3',
  foam: '#cdeef3',
  path: '#dcbf8e',
  fox: '#f08a3c',
  foxLight: '#fff1dc',
  gold: '#ffd36e',
  glass: '#a9dcef',
};
