// Tiny pixel-drawing helpers for the pieces we draw in code (Pip, the desk, the café and library furniture, the mist),
// and the Sprout Lands palette they share.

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

/** Sprout Lands palette colours used by the hand-drawn pieces. */
export const SL = {
  outline: '#754c60',
  ink: '#5c4e92',
  cream: '#f3f2c0',
  paper: '#f3e5c2',
  wood: '#c49a6c',
  woodLight: '#dcb98a',
  woodMid: '#aa7959',
  woodDark: '#90625d',
  leaf: '#8db15d',
  leafLight: '#c0d470',
  leafDark: '#67835c',
  tan: '#d79e61',
  tanDark: '#ba7c54',
  pink: '#d99a9a',
  rose: '#bd757e',
  blue: '#7ba6b4',
  sky: '#9bd4c3',
  gold: '#eae178',
  lit: '#f7ebaa',
  night: '#4c468b',
};

/** A colour made darker (k < 0) or lighter (k > 0), k from -1 to 1. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('');
}
