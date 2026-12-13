import Phaser from 'phaser';
import { pen, SL, type Pen } from './draw';

// Starwatch Hill (board M), drawn in the Sprout Lands palette: the low grassy mound where the pen stood, the
// telescope, the sundial, the sky board, blankets, beanbags, stone steps up from the Hub, and the stars.

const STONE = { light: '#c4bfb4', dark: '#8f8a86' };

function oval(p: Pen, cx: number, cy: number, rx: number, ry: number, col: string) {
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)));
    p.R(cx - w, cy + y, w * 2 + 1, 1, col);
  }
}

/** The hill's size: a low mound, lighter towards its top, with a darker lip along its south side. */
export const HILL = { rx: 88, ry: 46 };

/** The mound (176 x 94): soft rings of light over the grass below, and the lip. */
function drawHill(): Pen {
  const { rx, ry } = HILL;
  const w = rx * 2;
  const h = ry * 2 + 2;
  const p = pen(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = ((x + 0.5 - rx) / rx) ** 2 + ((y + 0.5 - ry) / ry) ** 2;
      if (d < 1) {
        if (d > 0.9 && y > ry + 14) p.R(x, y, 1, 1, '#9dbb5c');
        else p.R(x, y, 1, 1, d > 0.6 ? 'rgba(255,255,230,0.10)' : d > 0.25 ? 'rgba(255,255,230,0.18)' : 'rgba(255,255,230,0.26)');
      } else {
        const above = ((x + 0.5 - rx) / rx) ** 2 + ((y - 1.5 - ry) / ry) ** 2 < 1;
        if (above && y > ry) p.R(x, y, 1, 1, 'rgba(103,131,92,0.45)');
      }
    }
  return p;
}

/** A brass telescope on a tripod, pointing up to the north-east (28 x 34). */
function drawTelescope(): Pen {
  const p = pen(28, 34);
  for (const dx of [-8, 0, 8]) for (let i = 0; i < 14; i++) p.R(14 + Math.trunc((dx * i) / 13), 20 + i, 1, 1, SL.outline);
  for (let i = 0; i < 18; i++) p.R(6 + i, Math.trunc(18 - i * 0.7), 3, 5, SL.outline);
  for (let i = 1; i < 17; i++) p.R(7 + i, Math.trunc(18 - i * 0.7) + 1, 1, 3, i < 13 ? '#7ba6b4' : '#3f5c8c');
  p.R(21, 4, 5, 6, SL.outline);
  p.R(22, 5, 3, 4, SL.gold);
  p.R(12, 18, 4, 3, SL.outline);
  return p;
}

/** A stone sundial (24 x 22). */
function drawSundial(): Pen {
  const p = pen(24, 22);
  p.R(7, 12, 10, 10, SL.outline);
  p.R(8, 13, 8, 8, STONE.light);
  p.R(8, 19, 8, 2, STONE.dark);
  oval(p, 12, 9, 11, 5, SL.outline);
  oval(p, 12, 9, 10, 4, '#eadfc4');
  for (let a = 0; a < 360; a += 45) p.R(12 + Math.trunc(8 * Math.cos((a * Math.PI) / 180)), 9 + Math.trunc(3 * Math.sin((a * Math.PI) / 180)), 1, 1, SL.woodDark);
  p.R(11, 3, 2, 7, SL.outline);
  p.R(12, 9, 7, 1, '#b9a98a');
  return p;
}

/** A beanbag, one frame per colour (20 x 16 each). */
export const BEANBAG_COLOURS = [SL.gold, '#b892d8', '#e39a8a', '#8cc0c8'];
function drawBeanbags(): Pen {
  const p = pen(20 * BEANBAG_COLOURS.length, 16);
  BEANBAG_COLOURS.forEach((c, i) => {
    const o = i * 20;
    oval(p, o + 10, 9, 9, 6, SL.outline);
    oval(p, o + 10, 9, 8, 5, c);
    oval(p, o + 10, 6, 5, 2, '#ffffff55');
    p.R(o + 5, 6, 10, 1, SL.outline);
    p.R(o + 6, 12, 8, 1, '#00000022');
  });
  return p;
}

/** A checked blanket for two, one frame per colour (30 x 20 each). */
const BLANKETS = [SL.blue, SL.rose, SL.leaf];
function drawBlankets(): Pen {
  const w = 30;
  const h = 20;
  const p = pen(w * BLANKETS.length, h);
  BLANKETS.forEach((a, i) => {
    const o = i * w;
    p.R(o, 0, w, h, SL.outline);
    for (let y = 1; y < h - 1; y += 4) for (let x = 1; x < w - 1; x += 4) p.R(o + x, y, Math.min(4, w - 1 - x), Math.min(4, h - 1 - y), (x >> 2) + (y >> 2) & 1 ? a : SL.cream);
  });
  return p;
}

/** The sky board: last night's stars in a little night-blue frame (40 x 40). */
function drawSkyBoard(): Pen {
  const p = pen(40, 40);
  p.R(6, 22, 3, 18, SL.outline);
  p.R(31, 22, 3, 18, SL.outline);
  p.R(7, 26, 1, 13, SL.woodMid);
  p.R(32, 26, 1, 13, SL.woodMid);
  p.R(0, 0, 40, 26, SL.outline);
  p.R(1, 1, 38, 23, SL.woodMid);
  p.R(3, 3, 34, 19, '#2f3a5c');
  const pts = [[8, 16], [14, 9], [20, 13], [27, 6], [32, 12]];
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1];
    for (let i = 0; i < 9; i++) p.R(x0 + Math.trunc(((x1 - x0) * i) / 8), y0 + Math.trunc(((y1 - y0) * i) / 8), 1, 1, '#6a7aa8');
  }
  for (const [x, y] of pts) {
    p.R(x - 1, y, 3, 1, SL.gold);
    p.R(x, y - 1, 1, 3, SL.gold);
  }
  return p;
}

/** A flat stone step (20 x 6). */
function drawStep(): Pen {
  const p = pen(20, 6);
  p.R(0, 0, 20, 6, SL.outline);
  p.R(1, 0, 18, 4, STONE.light);
  p.R(1, 4, 18, 1, STONE.dark);
  return p;
}

/** Stars (7 x 7 frames): 0 a speck, 1 a small cross, 2 a big cross with a bright core. */
function drawStars(): Pen {
  const p = pen(21, 7);
  p.R(3, 3, 1, 1, '#fff6c8');
  p.R(9, 3, 3, 1, '#fff6c8');
  p.R(10, 2, 1, 3, '#fff6c8');
  p.R(14, 3, 7, 1, '#ffe39a');
  p.R(17, 0, 1, 7, '#ffe39a');
  p.R(16, 2, 3, 3, '#fff6c8');
  p.R(17, 3, 1, 1, '#ffffff');
  return p;
}

function sheet(scene: Phaser.Scene, key: string, p: Pen, fw: number, fh: number) {
  const tex = scene.textures.addCanvas(key, p.canvas);
  if (!tex) return;
  for (let i = 0; i < p.canvas.width / fw; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

export function addHillArt(scene: Phaser.Scene) {
  if (scene.textures.exists('hill')) return;
  scene.textures.addCanvas('hill', drawHill().canvas);
  scene.textures.addCanvas('telescope', drawTelescope().canvas);
  scene.textures.addCanvas('sundial', drawSundial().canvas);
  sheet(scene, 'beanbag', drawBeanbags(), 20, 16);
  sheet(scene, 'hill-blanket', drawBlankets(), 30, 20);
  scene.textures.addCanvas('sky-board', drawSkyBoard().canvas);
  scene.textures.addCanvas('stone-step', drawStep().canvas);
  sheet(scene, 'star', drawStars(), 7, 7);
}
