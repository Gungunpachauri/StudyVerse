import Phaser from 'phaser';
import { pen, SL, type Pen } from './draw';

// The Study Garden's own pieces, drawn in the Sprout Lands palette (no pack has them): the arbour (deck, trellis and
// posts), picnic tables, the garden sign and gate, the book crate, lanterns, string-light bulbs, lilies, fireflies,
// and blossom trees (the pack's tree, recoloured pink).

const ROSE = ['#bd757e', '#d99a9a', '#f0c2c8'];

function outlineBox(p: Pen, x: number, y: number, w: number, h: number, fill: string) {
  p.R(x, y, w, h, SL.outline);
  p.R(x + 1, y + 1, w - 2, h - 2, fill);
}

/** A cluster of roses with a leaf or two. */
function roses(p: Pen, x: number, y: number, n = 3) {
  p.R(x - 2, y + 1, 3, 2, SL.leafDark);
  p.R(x + 3, y - 1, 3, 2, SL.leaf);
  for (let i = 0; i < n; i++) {
    const cx = x + ((i * 3) % 5);
    const cy = y + (i % 2) * 2 - 1;
    p.R(cx, cy, 3, 3, SL.outline);
    p.R(cx, cy, 2, 2, ROSE[i % 3]);
  }
}

/** The arbour's plank deck (112 x 88, as the garden in town has it). */
function drawDeck(): Pen {
  const w = 112;
  const h = 88;
  const p = pen(w, h + 4);
  p.R(0, 0, w, h + 4, SL.outline);
  for (let y = 1; y < h - 1; y += 6) {
    p.R(1, y, w - 2, 6, (y / 6) % 2 < 1 ? SL.woodLight : '#d3ae7e');
    p.R(1, y + 5, w - 2, 1, SL.woodMid);
    // Board ends, staggered.
    for (let x = ((y * 7) % 30) + 8; x < w - 2; x += 34) p.R(x, y, 1, 5, SL.woodMid);
  }
  // The front edge: a darker lip and two steps down to the lane.
  p.R(1, h - 2, w - 2, 5, SL.woodMid);
  p.R(1, h - 2, w - 2, 1, SL.wood);
  return p;
}

/** The trellis along the back of the deck: a beam on two posts with a lattice and roses (120 x 44). */
function drawTrellis(): Pen {
  const w = 120;
  const h = 44;
  const p = pen(w, h);
  // Lattice.
  p.ctx.fillStyle = SL.woodMid;
  for (let i = -h; i < w; i += 8)
    for (let k = 0; k < h - 8; k++) {
      p.ctx.fillRect(i + k, 8 + k, 1, 1);
      p.ctx.fillRect(i + h - k, 8 + k, 1, 1);
    }
  p.ctx.clearRect(0, 8, 4, h);
  p.ctx.clearRect(w - 4, 8, 4, h);
  // Posts and beam.
  outlineBox(p, 0, 2, 6, h - 2, SL.wood);
  outlineBox(p, w - 6, 2, 6, h - 2, SL.wood);
  outlineBox(p, 0, 0, w, 7, SL.wood);
  p.R(1, 1, w - 2, 1, SL.woodLight);
  for (let x = 6; x < w - 8; x += 13) roses(p, x, 3 + (x % 3), 2 + (x % 2));
  return p;
}

/** A front post of the arbour, wound with roses (6 x 84). */
function drawPost(): Pen {
  const p = pen(10, 84);
  outlineBox(p, 2, 0, 6, 84, SL.wood);
  p.R(3, 1, 1, 82, SL.woodLight);
  for (let y = 6; y < 78; y += 17) roses(p, 3, y, 2);
  return p;
}

/** A picnic table seen from above: a bench either side (44 x 34). */
function drawPicnicTable(): Pen {
  const p = pen(44, 34);
  // North bench.
  outlineBox(p, 2, 0, 40, 6, SL.wood);
  p.R(3, 1, 38, 1, SL.woodLight);
  // Table top and legs.
  p.R(6, 22, 3, 6, SL.outline);
  p.R(35, 22, 3, 6, SL.outline);
  outlineBox(p, 0, 7, 44, 16, SL.wood);
  for (let y = 9; y < 22; y += 4) p.R(1, y, 42, 1, SL.woodMid);
  p.R(1, 8, 42, 1, SL.woodLight);
  // South bench.
  outlineBox(p, 2, 28, 40, 6, SL.wood);
  p.R(3, 29, 38, 1, SL.woodLight);
  return p;
}

/** A little rug for one, sage and cream checks with a fringe (22 x 14). */
function drawLittleRug(): Pen {
  const p = pen(22, 14);
  p.R(1, 0, 20, 14, SL.outline);
  for (let y = 1; y < 13; y++) for (let x = 2; x < 20; x++) p.R(x, y, 1, 1, ((x >> 1) + (y >> 1)) % 2 ? '#fbf3df' : '#9bbf8a');
  for (let y = 2; y < 13; y += 2) {
    p.R(0, y, 1, 1, '#fbf3df');
    p.R(21, y, 1, 1, '#fbf3df');
  }
  return p;
}

/** The garden sign: a post with a board that names the place (28 x 32). */
function drawGardenSign(): Pen {
  const p = pen(28, 32);
  p.R(12, 12, 4, 20, SL.outline);
  p.R(13, 12, 2, 19, SL.woodMid);
  outlineBox(p, 0, 0, 28, 15, SL.paper);
  p.R(1, 1, 26, 1, '#fffbe8');
  // A leaf and two lines of "writing".
  p.R(3, 4, 4, 3, SL.leaf);
  p.R(4, 7, 1, 3, SL.leafDark);
  p.R(9, 4, 15, 2, SL.ink);
  p.R(9, 8, 11, 2, SL.rose);
  roses(p, 22, 12, 2);
  return p;
}

/** A garden gate: a rose arch with a little board on top (40 x 48). */
function drawGate(): Pen {
  const p = pen(40, 48);
  outlineBox(p, 2, 10, 6, 38, SL.wood);
  outlineBox(p, 32, 10, 6, 38, SL.wood);
  // The arch.
  for (let x = 2; x < 38; x++) {
    const t = (x - 20) / 18;
    const y = Math.round(12 - 9 * (1 - t * t));
    p.R(x, y, 1, 6, SL.outline);
    p.R(x, y + 1, 1, 4, SL.wood);
  }
  for (const [x, y] of [[4, 8], [12, 4], [22, 3], [30, 6], [3, 20], [33, 24], [4, 34], [32, 38]] as [number, number][]) roses(p, x, y, 3);
  outlineBox(p, 10, 13, 20, 9, SL.paper);
  p.R(13, 16, 14, 2, SL.ink);
  return p;
}

/** A wooden crate of books, with a little speaker horn for the sounds (20 x 16). */
function drawCrate(): Pen {
  const p = pen(20, 16);
  // Book spines.
  const spines = [SL.rose, SL.blue, SL.gold, SL.leaf, SL.pink, SL.ink];
  spines.forEach((c, i) => {
    p.R(2 + i * 3, 1 + (i % 2), 3, 8, SL.outline);
    p.R(3 + i * 3, 2 + (i % 2), 1, 6, c);
  });
  outlineBox(p, 0, 7, 20, 9, SL.wood);
  p.R(1, 10, 18, 1, SL.woodMid);
  p.R(1, 8, 18, 1, SL.woodLight);
  return p;
}

/** A hanging lantern: frame 0 unlit, 1 lit (8 x 12 each). */
function drawLantern(): Pen {
  const p = pen(16, 12);
  for (let f = 0; f < 2; f++) {
    const x = f * 8;
    p.R(x + 3, 0, 2, 2, SL.outline);
    outlineBox(p, x + 1, 2, 6, 9, f ? SL.lit : '#cfe3dc');
    p.R(x + 1, 11, 6, 1, SL.outline);
  }
  return p;
}

/** A string-light bulb: frame 0 unlit, 1 lit (3 x 4 each). */
function drawBulb(): Pen {
  const p = pen(6, 4);
  for (let f = 0; f < 2; f++) {
    p.R(f * 3 + 1, 0, 1, 1, SL.outline);
    p.R(f * 3, 1, 3, 3, f ? '#ffe9a0' : '#d8d2c0');
  }
  return p;
}

/** Lily flowers: frame 0 pink, 1 white (the pond goal), on a pad (14 x 10 each). */
function drawLilies(): Pen {
  const p = pen(28, 10);
  for (let f = 0; f < 2; f++) {
    const x = f * 14;
    p.R(x + 1, 4, 12, 6, SL.leafDark);
    p.R(x + 2, 5, 10, 4, SL.leaf);
    p.R(x + 7, 6, 1, 3, SL.leafDark);
    const petal = f ? '#fbf7ee' : '#f0c2c8';
    const deep = f ? '#d8d6e6' : SL.pink;
    p.R(x + 3, 2, 8, 4, SL.outline);
    p.R(x + 5, 0, 4, 3, SL.outline);
    p.R(x + 4, 3, 6, 2, petal);
    p.R(x + 6, 1, 2, 2, petal);
    p.R(x + 4, 4, 2, 1, deep);
    p.R(x + 8, 4, 2, 1, deep);
    p.R(x + 6, 3, 2, 1, SL.gold);
  }
  return p;
}

/** A firefly: a soft yellow-green dot (5 x 5). */
function drawFirefly(): Pen {
  const p = pen(5, 5);
  p.R(1, 2, 3, 1, 'rgba(230,255,150,0.45)');
  p.R(2, 1, 1, 3, 'rgba(230,255,150,0.45)');
  p.R(2, 2, 1, 1, '#f6ffb0');
  return p;
}

/** The pack's tree in blossom: its leaves recoloured to pinks by brightness. */
function drawBlossom(scene: Phaser.Scene): Pen | null {
  if (!scene.textures.exists('tree')) return null;
  const src = scene.textures.get('tree').getSourceImage() as HTMLCanvasElement;
  const p = pen(src.width, src.height);
  p.ctx.drawImage(src, 0, 0);
  const img = p.ctx.getImageData(0, 0, src.width, src.height);
  const d = img.data;
  const ramp = ['#9c5f6e', SL.rose, '#e2a7b0', '#f3cdd3', '#fbe6e8'].map((h) => parseInt(h.slice(1), 16));
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
    if (d[i + 3] < 10 || g <= r || g <= b) continue;
    const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    const c = ramp[Math.min(ramp.length - 1, Math.floor(l * ramp.length * 1.15))];
    [d[i], d[i + 1], d[i + 2]] = [c >> 16, (c >> 8) & 255, c & 255];
  }
  p.ctx.putImageData(img, 0, 0);
  return p;
}

function sheet(scene: Phaser.Scene, key: string, p: Pen, fw: number, fh: number) {
  const tex = scene.textures.addCanvas(key, p.canvas);
  if (!tex) return;
  for (let i = 0; i < p.canvas.width / fw; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

/** Builds the garden's textures (after the pack's tree exists). */
export function addGardenArt(scene: Phaser.Scene) {
  if (scene.textures.exists('garden-deck')) return;
  scene.textures.addCanvas('garden-deck', drawDeck().canvas);
  scene.textures.addCanvas('garden-trellis', drawTrellis().canvas);
  scene.textures.addCanvas('garden-post', drawPost().canvas);
  scene.textures.addCanvas('picnic-table', drawPicnicTable().canvas);
  scene.textures.addCanvas('little-rug', drawLittleRug().canvas);
  scene.textures.addCanvas('garden-sign', drawGardenSign().canvas);
  scene.textures.addCanvas('garden-gate', drawGate().canvas);
  scene.textures.addCanvas('book-crate', drawCrate().canvas);
  sheet(scene, 'lantern', drawLantern(), 8, 12);
  sheet(scene, 'bulb', drawBulb(), 3, 4);
  sheet(scene, 'lily', drawLilies(), 14, 10);
  scene.textures.addCanvas('firefly', drawFirefly().canvas);
  const blossom = drawBlossom(scene);
  if (blossom) scene.textures.addCanvas('tree-blossom', blossom.canvas);
}
