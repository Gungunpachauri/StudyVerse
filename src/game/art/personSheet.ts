import { baseUrls, LPC, LPC_ROW, lpcRamps, PERSON, recolorLook, tintLayer, type Dir, type Look, type SheetName } from '../../logic/people';

// Canvas helpers with no Phaser dependency: used by the scenes and by the React character preview.

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not load ' + url));
    img.src = url;
  });
}

export type BaseSheets = Record<SheetName, CanvasImageSource>;

/** Loads a base character's sheets: idle, run and the two sitting ones. */
export async function loadBase(root: string, l: Look): Promise<BaseSheets> {
  const u = baseUrls(root, l.base);
  const names = Object.keys(u) as SheetName[];
  const imgs = await Promise.all(names.map((n) => loadImage(u[n])));
  return Object.fromEntries(names.map((n, i) => [n, imgs[i]])) as BaseSheets;
}

/** Builds the full sheet (see PERSON for the layout) with the look's colours. */
export function composePerson(src: BaseSheets, look: Look): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PERSON.w * PERSON.cols;
  c.height = PERSON.h * PERSON.rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src.idle, 0, 0);
  ctx.drawImage(src.run, 0, PERSON.h);
  // Sitting: the first idle-up frame lowered 4px, cut above the feet (the chair back covers the legs).
  ctx.drawImage(src.idle, 6 * PERSON.w, 0, PERSON.w, 26, 0, 2 * PERSON.h + 4, PERSON.w, 26);
  // Sitting facing front (the pack has none): each idle-down frame with the body lowered 2px and only the feet
  // kept below it, so the legs look folded. Seats with a front (armchairs, sofas) draw over the lap.
  for (let i = 0; i < 6; i++) {
    const sx = (18 + i) * PERSON.w;
    const dx = (PERSON.front + i - 2 * PERSON.cols) * PERSON.w;
    ctx.drawImage(src.idle, sx, 30, PERSON.w, 2, dx, 2 * PERSON.h + 30, PERSON.w, 2);
    ctx.drawImage(src.idle, sx, 0, PERSON.w, 28, dx, 2 * PERSON.h + 2, PERSON.w, 28);
  }
  // Lying in bed: the first idle-down frame's head and shoulders, at the bottom of the cell (the duvet covers the rest).
  ctx.drawImage(src.idle, 18 * PERSON.w, 9, PERSON.w, 14, (PERSON.lie % PERSON.cols) * PERSON.w, 2 * PERSON.h + 18, PERSON.w, 14);
  // Sitting sideways on a chair, and lounging on a sofa: 32x32 frames.
  ctx.drawImage(src.sit, 0, 3 * PERSON.h);
  ctx.drawImage(src.sit2, 0, 4 * PERSON.h);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  recolorLook(data.data, look);
  ctx.putImageData(data, 0, 0);
  return c;
}

/** The packed LPC sheet of a look's base character (scripts/build-lpc.py). */
export const lpcUrl = (root: string, l: Look) => `${root}art/lpc/${l.base}.png`;

/**
 * Builds an LPC character in the same layout as composePerson, at twice the size (32x64 frames, 64x64 wide frames):
 * the game draws it at half scale, so it stands in the same place as today's characters with twice the detail.
 */
export function composeLpc(src: CanvasImageSource, look: Look): HTMLCanvasElement {
  const K = 2;
  const F = LPC.frame;
  // 1. Flatten the four layers into one LPC sheet (896x256), tinting trousers, top and hair.
  const flat = document.createElement('canvas');
  flat.width = 896;
  flat.height = LPC.band;
  const fctx = flat.getContext('2d', { willReadFrequently: true })!;
  const ramps = lpcRamps(look);
  const layer = document.createElement('canvas');
  layer.width = 896;
  layer.height = LPC.band;
  const lctx = layer.getContext('2d', { willReadFrequently: true })!;
  (['skin', 'legs', 'top', 'hair'] as const).forEach((name) => {
    lctx.clearRect(0, 0, 896, LPC.band);
    lctx.drawImage(src, 0, LPC.layers[name] * LPC.band, 896, LPC.band, 0, 0, 896, LPC.band);
    if (name !== 'skin') {
      const d = lctx.getImageData(0, 0, 896, LPC.band);
      tintLayer(d.data, ramps[name]);
      lctx.putImageData(d, 0, 0);
    }
    fctx.drawImage(layer, 0, 0);
  });
  // 2. Lay the frames out like today's sheet. Grid frames are the middle 32px of each 64px LPC frame.
  const W = PERSON.w * K;
  const H = PERSON.h * K;
  const c = document.createElement('canvas');
  c.width = W * PERSON.cols;
  c.height = H * PERSON.rows;
  const ctx = c.getContext('2d')!;
  const cell = (ax: number, col: number, dir: Dir) => [ax + col * F, LPC_ROW[dir] * F] as const;
  /** Copy an LPC frame into a grid frame, shifted by (dx, dy) texture pixels so it rests on the seat like today's. */
  const grid = (ax: number, col: number, dir: Dir, frame: number, dx = 0, dy = 0) => {
    const [sx, sy] = cell(ax, col, dir);
    const x = (frame % PERSON.cols) * W;
    const y = Math.floor(frame / PERSON.cols) * H;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, W, H);
    ctx.clip();
    ctx.drawImage(flat, sx + (F - W) / 2, sy, W, H, x + dx, y + dy, W, H);
    ctx.restore();
  };
  // Measured against today's characters: LPC's chair-sitting frames sit 3.5px high from behind, and 4.5px forward
  // from the side (in world pixels; texture pixels are twice that).
  const SIT_BACK_DY = 7;
  const SIT_SIDE_DX = 9;
  // Facing front, LPC's sitter has their hips low in the frame: lift them 4px so they sit on the seat, feet hanging.
  const SIT_FRONT_DY = -8;
  const order: Dir[] = ['right', 'up', 'left', 'down'];
  const IDLE = [0, 0, 0, 1, 1, 1];
  const WALK = [1, 2, 4, 5, 6, 8];
  order.forEach((dir, d) => {
    for (let i = 0; i < 6; i++) {
      grid(LPC.idleX, IDLE[i], dir, d * 6 + i);
      grid(LPC.walkX, WALK[i], dir, PERSON.cols + d * 6 + i);
    }
  });
  // Sitting on a chair: the third LPC sit frame. At the desk from behind, and facing front.
  grid(LPC.sitX, 2, 'up', PERSON.sit, 0, SIT_BACK_DY);
  for (let i = 0; i < 6; i++) grid(LPC.sitX, 2, 'down', PERSON.front + i, 0, SIT_FRONT_DY);
  // Lying in bed: head and shoulders of the first idle-down frame, at the bottom of the cell.
  {
    const [sx, sy] = cell(LPC.idleX, 0, 'down');
    const top = 12;
    const h = 30;
    const f = PERSON.lie;
    const fx = (f % PERSON.cols) * W;
    const fy = Math.floor(f / PERSON.cols) * H + H - h;
    ctx.drawImage(flat, sx + (F - W) / 2, sy + top, W, h, fx, fy, W, h);
    closeEyes(ctx, fx, fy, W, h);
  }
  // Wide frames (64x64): sitting sideways on chairs and sofas.
  const WIDE = PERSON.wide * K;
  const wide = (dir: Dir, n: number) => {
    const [sx, sy] = cell(LPC.sitX, 2, dir);
    // Facing right means the back rests on the left: pull the sitter back against it (and the other way round).
    const dx = dir === 'right' ? -SIT_SIDE_DX : SIT_SIDE_DX;
    const x = (n % 12) * WIDE;
    const y = PERSON.gridRows * H + Math.floor(n / 12) * WIDE;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, WIDE, WIDE);
    ctx.clip();
    ctx.drawImage(flat, sx, sy, F, F, x + dx, y, WIDE, WIDE);
    ctx.restore();
  };
  for (let i = 0; i < 6; i++) {
    wide('right', i);
    wide('left', 6 + i);
    wide('right', 12 + i);
    wide('left', 18 + i);
  }
  return c;
}

/**
 * Asleep: paints a face's open eyes shut. Eye pixels (whites, and blue or cyan irises) are found in each half of the
 * face, covered with the skin colour between them, and a dark lash line is drawn along the bottom of each.
 */
function closeEyes(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const at = (i: number, j: number) => (j * w + i) * 4;
  const isEye = (i: number, j: number) => {
    const k = at(i, j);
    const [r, g, b, a] = [d[k], d[k + 1], d[k + 2], d[k + 3]];
    return a > 100 && ((r > 225 && g > 225 && b > 225) || b > r + 25);
  };
  const boxes = [0, 1].map((half) => {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let j = 0; j < h; j++)
      for (let i = half ? w / 2 : 0; i < (half ? w : w / 2); i++)
        if (isEye(i, j)) {
          x0 = Math.min(x0, i);
          x1 = Math.max(x1, i);
          y0 = Math.min(y0, j);
          y1 = Math.max(y1, j);
        }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  });
  const [L, R] = boxes;
  if (!L || !R) return;
  // Skin: the pixel between the eyes. The lash line sits on the lower lid, like a sleeping smile.
  const between = at(Math.round((L.x1 + R.x0) / 2), Math.round((L.y0 + L.y1) / 2));
  const skin = d.slice(between, between + 4);
  const lash = [40, 26, 30, 255];
  for (const b of [L, R]) {
    for (let j = b.y0; j <= b.y1; j++)
      for (let i = b.x0; i <= b.x1; i++) d.set(skin, at(i, j));
    for (let i = b.x0; i <= b.x1; i++) {
      const k = at(i, b.y1);
      d.set(lash, k);
    }
  }
  ctx.putImageData(img, x, y);
}
