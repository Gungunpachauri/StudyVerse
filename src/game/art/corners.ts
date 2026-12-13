import Phaser from 'phaser';
import { pen, SL, type Pen } from './draw';
import { addHillArt } from './hill';

// The town's new corners, drawn in the Sprout Lands palette: the allotments' bed frames, sign stakes and tool shed, the
// campfire and its log seats, and the café terrace's deck and parasols.

function box(p: Pen, x: number, y: number, w: number, h: number, fill: string) {
  p.R(x, y, w, h, SL.outline);
  p.R(x + 1, y + 1, w - 2, h - 2, fill);
}

/** The terrace's plank deck (160 x 48). */
function drawTerraceDeck(): Pen {
  const w = 160;
  const h = 48;
  const p = pen(w, h);
  p.R(0, 0, w, h, SL.outline);
  for (let x = 1; x < w - 1; x += 8) {
    p.R(x, 1, 8, h - 2, (x >> 3) % 2 ? SL.woodLight : '#d3ae7e');
    p.R(x + 7, 1, 1, h - 2, SL.woodMid);
    for (let y = ((x * 5) % 20) + 6; y < h - 2; y += 26) p.R(x, y, 7, 1, SL.woodMid);
  }
  p.R(1, h - 3, w - 2, 2, SL.woodMid);
  return p;
}

/** The deck at the pier's end (144 x 48): boards running across, a darker edge, posts at the corners. */
function drawPierDeck(): Pen {
  const w = 144;
  const h = 48;
  const p = pen(w, h);
  p.R(0, 0, w, h, SL.outline);
  for (let y = 1; y < h - 4; y += 6) {
    p.R(1, y, w - 2, 6, (y / 6) % 2 < 1 ? SL.woodLight : '#d3ae7e');
    p.R(1, y + 5, w - 2, 1, SL.woodMid);
    for (let x = ((y * 7) % 30) + 10; x < w - 4; x += 34) p.R(x, y, 1, 5, SL.woodMid);
  }
  p.R(1, h - 4, w - 2, 3, SL.woodMid);
  // The walkway joins in the middle of the north edge.
  p.R(49, 0, 46, 1, SL.woodLight);
  for (const [x, y] of [[1, 1], [w - 5, 1], [1, h - 7], [w - 5, h - 7]] as [number, number][]) {
    p.R(x, y, 4, 6, SL.outline);
    p.R(x + 1, y + 1, 2, 4, SL.wood);
  }
  return p;
}

/** A fishing lounger facing you, reclined, two colourways (20 x 30 each): a tall striped back leaning away, the seat,
 *  a footrest, and a rod in a holder on its right arm. */
function drawLoungers(): Pen {
  const p = pen(40, 30);
  [['#5f9fb3', '#fbf3df'], ['#d97f8a', '#fbf3df']].forEach(([a, b], i) => {
    const o = i * 20;
    // The back, leaning away: narrower at the top.
    p.R(o + 3, 0, 14, 1, SL.outline);
    p.R(o + 2, 1, 16, 13, SL.outline);
    for (let x = 0; x < 14; x++) p.R(o + 3 + x, 1, 1, 13, Math.floor(x / 2) % 2 ? b : a);
    p.R(o + 3, 1, 14, 2, '#ffffff');
    // The seat and footrest, coming towards you.
    p.R(o + 1, 13, 18, 12, SL.outline);
    p.R(o + 2, 14, 16, 4, SL.woodLight);
    p.R(o + 2, 14, 16, 1, '#f3e2bd');
    p.R(o + 2, 19, 16, 5, a);
    p.R(o + 2, 19, 16, 1, b);
    p.R(o + 1, 25, 2, 5, SL.outline);
    p.R(o + 17, 25, 2, 5, SL.outline);
    // The rod holder on the right arm.
    p.R(o + 17, 12, 3, 4, SL.outline);
    p.R(o + 18, 13, 1, 2, SL.wood);
  });
  return p;
}

/** A café parasol, seen from above: a striped round canopy (34 x 26) with its pole below. */
function drawParasol(): Pen {
  const p = pen(34, 30);
  p.R(16, 14, 2, 16, SL.outline);
  p.C(17, 11, 11, SL.outline);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    p.ctx.fillStyle = i % 2 ? '#fbf3df' : SL.rose;
    p.ctx.beginPath();
    p.ctx.moveTo(17, 11);
    p.ctx.arc(17, 11, 10, a0, a0 + Math.PI / 4);
    p.ctx.closePath();
    p.ctx.fill();
  }
  // Pixel-crisp again: snap the arc's soft edge to the two colours.
  const img = p.ctx.getImageData(0, 0, 34, 30);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 100 ? 255 : 0;
  p.ctx.putImageData(img, 0, 0);
  p.R(16, 10, 2, 2, SL.outline);
  return p;
}

/** A rowboat seen from above, moored (32 x 14). */
function drawRowboat(): Pen {
  const p = pen(32, 14);
  for (let x = 0; x < 32; x++) {
    const t = Math.abs(x - 15.5) / 16;
    const h = Math.round(6 - 5 * t * t * t * 2);
    if (h <= 0) continue;
    p.R(x, 7 - h, 1, h * 2, SL.outline);
    if (h > 1) p.R(x, 8 - h, 1, h * 2 - 2, x % 6 < 3 ? SL.woodMid : SL.wood);
    if (h > 3) p.R(x, 10 - h, 1, h * 2 - 6, '#8a6a52');
  }
  p.R(10, 3, 2, 8, SL.woodLight);
  p.R(20, 3, 2, 8, SL.woodLight);
  p.R(14, 6, 9, 1, SL.woodLight); // an oar
  return p;
}

/** A little sailboat far out on the water (28 x 34). */
function drawSailboat(): Pen {
  const p = pen(28, 34);
  p.R(13, 2, 2, 24, SL.outline);
  for (let y = 0; y < 20; y++) {
    const w = Math.round((y / 20) * 11);
    p.R(15, 4 + y, w + 1, 1, SL.outline);
    if (w > 0) p.R(15, 4 + y, w, 1, y % 7 === 6 ? SL.pink : '#fbf7ee');
  }
  for (let y = 0; y < 14; y++) {
    const w = Math.round((y / 14) * 7);
    p.R(12 - w, 10 + y, w + 1, 1, SL.outline);
    if (w > 0) p.R(13 - w, 10 + y, w, 1, '#fbf7ee');
  }
  p.R(2, 26, 24, 6, SL.outline);
  p.R(3, 26, 22, 4, SL.rose);
  p.R(6, 31, 16, 2, SL.outline);
  return p;
}

/** A red and white buoy (8 x 10). */
function drawBuoy(): Pen {
  const p = pen(8, 10);
  box(p, 1, 2, 6, 7, '#d85a5a');
  p.R(2, 5, 4, 2, '#fbf3df');
  p.R(3, 0, 2, 2, SL.outline);
  return p;
}

/** A lighthouse on a rocky islet: frame 0 by day, 1 with its lamp lit (30 x 58 each). */
function drawLighthouse(): Pen {
  const p = pen(60, 58);
  for (let f = 0; f < 2; f++) {
    const o = f * 30;
    // Rocks.
    for (const [x, y, w] of [[1, 48, 12], [9, 46, 14], [17, 49, 12], [4, 52, 22]] as [number, number, number][]) {
      p.R(o + x, y, w, 7, SL.outline);
      p.R(o + x + 1, y + 1, w - 2, 4, '#c4b8a4');
      p.R(o + x + 1, y + 1, w - 2, 1, '#ddd3c0');
    }
    // Tower: white with red bands, narrowing upwards.
    for (let y = 14; y < 48; y++) {
      const w = 8 + Math.round(((y - 14) / 34) * 6);
      const x = 15 - Math.floor(w / 2);
      p.R(o + x - 1, y, w + 2, 1, SL.outline);
      p.R(o + x, y, w, 1, Math.floor((y - 14) / 8) % 2 ? '#d85a5a' : '#fbf7ee');
    }
    // Lamp room and roof.
    box(p, o + 9, 8, 12, 7, f ? '#fff2a8' : '#cfe3dc');
    p.R(o + 12, 9, 1, 5, SL.outline);
    p.R(o + 17, 9, 1, 5, SL.outline);
    p.R(o + 8, 6, 14, 2, SL.outline);
    p.R(o + 10, 3, 10, 3, '#d85a5a');
    p.R(o + 10, 3, 10, 1, SL.outline);
    p.R(o + 14, 0, 2, 3, SL.outline);
  }
  return p;
}

/** A vine-covered wooden arch into the mist (48 x 56). */
function drawMistArch(): Pen {
  const p = pen(48, 56);
  // Posts.
  for (const x of [5, 37]) {
    box(p, x, 14, 6, 42, SL.woodMid);
    p.R(x + 1, 15, 1, 40, SL.wood);
  }
  // The curved top: a thick band of wood.
  for (let a = 0; a <= 64; a++) {
    const t = Math.PI - (a / 64) * Math.PI;
    const x = Math.round(24 + Math.cos(t) * 16);
    const y = Math.round(17 - Math.sin(t) * 13);
    p.R(x - 3, y - 2, 6, 5, SL.outline);
  }
  for (let a = 0; a <= 64; a++) {
    const t = Math.PI - (a / 64) * Math.PI;
    p.R(Math.round(24 + Math.cos(t) * 16) - 2, Math.round(17 - Math.sin(t) * 13) - 1, 4, 3, SL.woodMid);
  }
  // Vines: leaves along the arch and down the posts, with a few lilac flowers.
  const leaf = (x: number, y: number, i: number) => {
    p.R(x, y, 3, 2, SL.outline);
    p.R(x, y, 2, 1, i % 3 ? '#8db15d' : '#5f8a4a');
  };
  for (let a = 0, i = 0; a <= 64; a += 4, i++) {
    const t = Math.PI - (a / 64) * Math.PI;
    leaf(Math.round(24 + Math.cos(t) * (15 + (i % 2) * 3)) - 1, Math.round(17 - Math.sin(t) * (12 + (i % 2) * 3)), i);
  }
  for (let y = 18, i = 0; y < 52; y += 4, i++) {
    leaf(4 + (i % 2) * 4, y, i);
    leaf(36 + ((i + 1) % 2) * 4, y + 2, i + 1);
  }
  for (const [x, y] of [[12, 8], [33, 9], [6, 30], [41, 40], [23, 3]] as [number, number][]) {
    p.R(x, y, 2, 2, '#b89ad8');
    p.R(x, y, 1, 1, '#e6d8f5');
  }
  return p;
}

const STONE = { light: '#c4bfb4', dark: '#8f8a86' };

/** An oval of pixels (filled). */
function oval(p: Pen, cx: number, cy: number, rx: number, ry: number, col: string) {
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)));
    p.R(cx - w, cy + y, w * 2 + 1, 1, col);
  }
}

/** The fire pit (34 x 30 frames): 0 cold, 1-3 flames, 4 embers. A ring of twelve stones round crossed logs. */
function drawCampfire(): Pen {
  const p = pen(34 * 5, 30);
  const flames: [number, number, number, number, string][][] = [
    [[11, 10, 12, 10, '#e06a3a'], [13, 5, 8, 12, '#f0a040'], [15, 1, 4, 13, SL.gold], [10, 8, 3, 6, '#f0a040'], [21, 7, 3, 7, '#f0a040'], [16, 9, 2, 6, '#fff6c8']],
    [[11, 9, 12, 11, '#e06a3a'], [12, 6, 9, 11, '#f0a040'], [14, 2, 5, 12, SL.gold], [9, 10, 3, 5, '#f0a040'], [22, 6, 3, 8, '#f0a040'], [15, 8, 3, 7, '#fff6c8']],
    [[11, 11, 12, 9, '#e06a3a'], [13, 4, 8, 13, '#f0a040'], [16, 0, 4, 14, SL.gold], [10, 7, 3, 7, '#f0a040'], [20, 9, 3, 5, '#f0a040'], [17, 10, 2, 5, '#fff6c8']],
  ];
  for (let f = 0; f < 5; f++) {
    const o = f * 34;
    // The back half of the ring first, then the logs, then the front stones.
    const stones = Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180;
      return [17 + Math.trunc(14 * Math.cos(a)), 20 + Math.trunc(8 * Math.sin(a))];
    });
    const stone = ([x, y]: number[]) => {
      p.R(o + x - 3, y - 2, 6, 5, SL.outline);
      p.R(o + x - 2, y - 2, 4, 3, STONE.light);
      p.R(o + x - 2, y + 1, 4, 1, STONE.dark);
    };
    stones.filter(([, y]) => y <= 20).forEach(stone);
    if (f === 0) {
      p.R(o + 11, 18, 12, 4, SL.outline);
      p.R(o + 12, 16, 10, 4, '#8a8a8a');
      p.R(o + 14, 14, 3, 2, '#bcbcbc');
      p.R(o + 9, 19, 16, 3, SL.outline);
      p.R(o + 10, 19, 14, 2, '#6a5a5e');
    } else {
      p.R(o + 9, 18, 16, 4, SL.outline);
      p.R(o + 10, 19, 14, 2, SL.woodMid);
      p.R(o + 13, 15, 8, 8, SL.outline);
      p.R(o + 14, 16, 6, 6, SL.woodDark);
      if (f === 4) {
        for (const [x, y] of [[11, 19], [15, 17], [19, 20], [17, 18], [13, 20]]) p.R(o + x, y, 2, 1, '#e8794a');
        p.R(o + 16, 18, 2, 1, SL.gold);
      } else for (const [x, y, w, h, c] of flames[f - 1]) p.R(o + x, y, w, h, c);
    }
    stones.filter(([, y]) => y > 20).forEach(stone);
  }
  return p;
}

/** A log to sit on, lying across, with its cut ends showing (34 x 14). */
function drawLogSeat(): Pen {
  const w = 34;
  const p = pen(w, 14);
  p.R(0, 2, w, 12, SL.outline);
  p.R(1, 3, w - 2, 9, SL.woodMid);
  p.R(1, 3, w - 2, 2, SL.woodLight);
  for (let x = 6; x < w - 4; x += 7) p.R(x, 6, 3, 1, SL.woodDark);
  for (const cx of [3, w - 4]) {
    oval(p, cx, 7, 3, 5, SL.outline);
    oval(p, cx, 7, 2, 4, SL.woodLight);
    p.R(cx, 7, 1, 1, SL.woodMid);
  }
  return p;
}

/** A tree stump to sit on, its cut top showing (16 x 14). */
function drawStump(): Pen {
  const p = pen(16, 14);
  p.R(1, 4, 14, 10, SL.outline);
  p.R(2, 7, 12, 6, SL.woodMid);
  p.R(4, 9, 1, 3, SL.woodDark);
  p.R(10, 8, 1, 4, SL.woodDark);
  oval(p, 8, 4, 7, 3, SL.outline);
  oval(p, 8, 4, 6, 2, SL.woodLight);
  p.R(6, 4, 4, 1, '#e8cda0');
  p.R(8, 4, 1, 1, SL.woodMid);
  return p;
}

/** The sign for tonight: a wide board with a little flame and two lines of writing (44 x 40). */
function drawFireSign(): Pen {
  const p = pen(44, 40);
  p.R(6, 18, 3, 22, SL.outline);
  p.R(35, 18, 3, 22, SL.outline);
  p.R(7, 22, 1, 17, SL.woodMid);
  p.R(36, 22, 1, 17, SL.woodMid);
  p.R(0, 2, 44, 22, SL.outline);
  p.R(1, 3, 42, 19, SL.woodLight);
  p.R(1, 20, 42, 2, SL.woodMid);
  p.R(5, 9, 5, 8, SL.outline);
  p.R(6, 10, 3, 6, '#f0a040');
  p.R(7, 8, 1, 3, SL.gold);
  p.R(14, 8, 24, 2, SL.woodDark);
  p.R(14, 13, 18, 2, SL.woodDark);
  return p;
}

/** The trodden clearing round the fire (120 x 84): path-coloured sand, a darker rim and a grass lip below. */
export const CLEARING = { w: 120, h: 84, cx: 60, cy: 40, rx: 58, ry: 39 };
function drawClearing(): Pen {
  const { w, h, cx, cy, rx, ry } = CLEARING;
  const p = pen(w, h);
  const inside = (x: number, y: number) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (inside(x, y)) {
        const rim = !(inside(x + 1, y) && inside(x - 1, y) && inside(x, y + 1) && inside(x, y - 1));
        const n = (x * 73856093) ^ (y * 19349663);
        p.R(x, y, 1, 1, rim ? '#d3b080' : (n & 255) < 10 ? '#dcb98a' : (n & 255) > 248 ? '#f2dfbd' : '#e8cfa6');
      } else if (inside(x, y - 1) || inside(x, y - 2)) p.R(x, y, 1, 1, '#9dbb5c');
    }
  return p;
}

/** The paper lantern colours, in order (the lantern sheet's frames and the colour picker). */
export const LANTERN_COLOURS = ['#e8a04a', '#eae178', '#d97f8a', '#7ec3d9', '#b89ad8'];

/** A paper lantern floating on the water, one frame per colour (10 x 12 each). */
function drawLanterns(): Pen {
  const p = pen(50, 12);
  LANTERN_COLOURS.forEach((c, i) => {
    const o = i * 10;
    p.R(o + 1, 1, 8, 9, SL.outline);
    p.R(o + 2, 2, 6, 7, c);
    p.R(o + 3, 3, 2, 4, '#fff6dc');
    p.R(o + 2, 4, 6, 1, SL.outline);
    p.R(o + 3, 0, 4, 1, SL.outline);
    p.R(o + 2, 10, 6, 2, '#2e244055');
  });
  return p;
}

function sheet(scene: Phaser.Scene, key: string, p: Pen, fw: number, fh: number) {
  const tex = scene.textures.addCanvas(key, p.canvas);
  if (!tex) return;
  for (let i = 0; i < p.canvas.width / fw; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

export function addCornerArt(scene: Phaser.Scene) {
  addHillArt(scene);
  if (scene.textures.exists('terrace-deck')) return;
  scene.textures.addCanvas('terrace-deck', drawTerraceDeck().canvas);
  scene.textures.addCanvas('parasol', drawParasol().canvas);
  scene.textures.addCanvas('pier-deck', drawPierDeck().canvas);
  sheet(scene, 'lounger', drawLoungers(), 20, 30);
  scene.textures.addCanvas('rowboat', drawRowboat().canvas);
  scene.textures.addCanvas('sailboat', drawSailboat().canvas);
  scene.textures.addCanvas('buoy', drawBuoy().canvas);
  sheet(scene, 'lighthouse', drawLighthouse(), 30, 58);
  scene.textures.addCanvas('mist-arch', drawMistArch().canvas);
  sheet(scene, 'campfire', drawCampfire(), 34, 30);
  scene.textures.addCanvas('log-seat', drawLogSeat().canvas);
  scene.textures.addCanvas('stump-seat', drawStump().canvas);
  scene.textures.addCanvas('fire-sign', drawFireSign().canvas);
  scene.textures.addCanvas('fire-clearing', drawClearing().canvas);
  sheet(scene, 'paper-lantern', drawLanterns(), 10, 12);
}
