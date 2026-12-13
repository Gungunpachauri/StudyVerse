import Phaser from 'phaser';
import { hint } from '../hints';
import { TILE } from '../../config';
import { bus } from '../events';
import { gameStore } from '../../store/store';
import { PROP } from '../art/generate';
import type { SeatPose } from '../../logic/people';
import type { RoomItem } from '../art/generate';
import type { Interactable } from './WorldScene';
import { placeFurniture, type Piece } from '../world/furniture';
import { DOCK_X, MIST_ARCH_Y, MIST_X, PIER_DECK, PIER_X, TERRACE, TOWN_BENCHES, WALK_PATH_Y, WALK_SIGN } from '../world/townMap';
import { MIST_MAX_STEPS } from '../../store/store';
import { peers, someoneSittingAt } from '../../net/peers';
import { hash } from '../art/draw';

/** What the town scene lends its corners (its own protected helpers). */
export interface CornerApi {
  /** Hold the player still (rowing) or let them walk again. */
  freeze: (on: boolean) => void;
  scene: Phaser.Scene;
  block: (x: number, y: number, w: number, h: number) => unknown;
  sitOn: (x: number, y: number, pose: SeatPose, depth: number, standX: number, standY: number) => void;
  partnerAt: (x: number, y: number, dx?: number, dy?: number) => boolean;
  addLight: (x: number, y: number, size: number, alpha?: number) => Phaser.GameObjects.Image;
  sparkle: (x: number, y: number, color: number, rise: number) => void;
  seatsFor: (pieces: { item: RoomItem; x: number; y: number }[]) => Interactable[];
  player: () => Phaser.GameObjects.Sprite;
  sitting: () => boolean;
  dock: { y0: number; y1: number };
  pier: { y0: number; y1: number; deck: number };
  isLand: (x: number, y: number) => boolean;
  /** The map's size (px) and how much open sea shows round it. */
  size: { w: number; h: number; sea: number };
  onCleanup: (fn: () => void) => void;
}

const toast = (t: string) => bus.emit('toast', t);
const say = (list: string[]) => list[Math.floor(Math.random() * list.length)];

/**
 * The town's corners: the boat dock, the fishing deck, the café terrace and the sea round the island. Returns their interactions and
 * a tick for the living bits (the fishing lines, the lighthouse).
 */
export function buildCorners(api: CornerApi): { its: Interactable[]; update: (dt: number) => void } {
  const its: Interactable[] = [];
  const updates: ((dt: number) => void)[] = [];
  dock(api);
  terrace(api, its);
  updates.push(pier(api, its));
  walk(api, its);
  updates.push(mist(api, its));
  updates.push(sea(api));
  return { its, update: (dt) => updates.forEach((u) => u(dt)) };
}

// ---------------- D: the boat dock ----------------

const FISH = ['little perch', 'silver minnow', 'speckled trout', 'sleepy carp', 'tiny crab (you let it go)', 'old boot (very cosy)', 'shiny pebble', 'striped bream', 'moon jelly (gently put back)'];
const FISH_KEY = 'studyverse-fish';

/** The dock east of the pier: only for the rowboat out to the Islet now (see townShore). Fishing is on the pier's deck. */
function dock(api: CornerApi) {
  const { scene } = api;
  const { y0, y1 } = api.dock;
  for (let y = y0; y <= y1; y++) for (const x of [DOCK_X, DOCK_X + 1]) scene.add.image(x * TILE, y * TILE, 'bridge', y === y0 ? 0 : 1).setOrigin(0).setDepth(-8);
  for (const dx of [2, 30]) scene.add.rectangle(DOCK_X * TILE + dx, (y1 + 1) * TILE - 2, 2, 5, 0x754c60).setDepth((y1 + 1) * TILE);
}

// ---------------- A: the café terrace ----------------

function terrace(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  const x0 = TERRACE.x * TILE;
  const y0 = TERRACE.y * TILE;
  scene.add.image(x0, y0, 'terrace-deck').setOrigin(0).setDepth(-7);
  // Two bistro tables between side chairs, each under a parasol.
  const pieces: Piece[] = [];
  const tables = [x0 + 24, x0 + 106];
  for (const tx of tables) {
    const ty = y0 + 12;
    pieces.push(
      { item: 'bistroTable', x: tx, y: ty, block: [tx + 3, ty + 12, 20, 14] },
      { item: 'chairRight', x: tx - 16, y: ty - 5, block: [tx - 15, ty + 15, 14, 10] },
      { item: 'chairLeft', x: tx + 26, y: ty - 5, block: [tx + 27, ty + 15, 14, 10] },
    );
    scene.add.image(tx + 13, ty + 12, 'parasol').setOrigin(0.5, 1).setDepth(ty + 60);
  }
  placeFurniture(scene, pieces, (x, y, w, h) => api.block(x, y, w, h));
  its.push(...api.seatsFor(pieces));
  // Pots at both ends, and string lights along the back.
  for (const px of [x0 + 2, x0 + TERRACE.w * TILE - 14]) scene.add.image(px + 6, y0 + 46, 'planter').setOrigin(0.5, 1).setDepth(y0 + 44);
  for (let i = 0; i < 16; i++) {
    const bx = x0 + 6 + i * 10;
    const by = y0 - 2 + Math.round(3 * Math.sin((i / 15) * Math.PI));
    scene.add.image(bx, by, 'bulb', 1).setOrigin(0.5, 0).setDepth(y0 + 2);
    if (i % 3 === 1) api.addLight(bx, by + 2, 26, 0.45);
  }
}

// ---------------- the sea round the island ----------------

/** Boats at the dock and the pier, sailboats far out, buoys, rocks in the shallows and a lighthouse on its islet. */
function sea(api: CornerApi) {
  const { scene, size } = api;
  const { w: W, h: H, sea: S } = size;
  const T = TILE;
  const bob = (o: Phaser.GameObjects.Image, amp = 1, ms = 1600) => scene.tweens.add({ targets: o, y: o.y + amp, duration: ms + Math.random() * 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

  // Rowboats tied up beside the boat dock and the pier.
  bob(scene.add.image((PIER_X - 1) * T - 30, (api.pier.y0 + 1) * T + 6, 'rowboat').setFlipX(true).setDepth(-7.5));

  // Rocks and foam in the shallows: here and there on water cells that touch the shore.
  const cols = W / T;
  const rows = H / T;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (api.isLand(x, y)) continue;
      const shore = api.isLand(x + 1, y) || api.isLand(x - 1, y) || api.isLand(x, y + 1) || api.isLand(x, y - 1);
      if (!shore || Math.abs(x - PIER_X) < 3 || Math.abs(x - DOCK_X) < 4) continue;
      const h = hash(x * 13 + 5, y * 7 + 1);
      if (h < 0.045) scene.add.image(x * T + 8, y * T + 14, 'props', h < 0.02 ? PROP.pebble : PROP.rock).setOrigin(0.5, 1).setDepth(-7.6);
    }

  // Buoys bobbing off the south shore, between the pier and the dock and beyond.
  for (const [x, y] of [[PIER_X + 6, 1.4], [PIER_X + 14, 2.2], [PIER_X - 9, 1.8], [DOCK_X + 7, 1.2]] as [number, number][])
    bob(scene.add.image(x * T, 55 * T + y * T, 'buoy').setDepth(-7.5), 1.5, 1100);

  // Sailboats drifting slowly far out, on three sides.
  const boats: [number, number, number][] = [
    [W + S * 0.55, H * 0.35, -1],
    [-S * 0.5, H * 0.7, 1],
    [W * 0.25, H + S * 0.6, 1],
    [W * 0.7, -S * 0.5, -1],
  ];
  for (const [x, y, dir] of boats) {
    const b = scene.add.image(x, y, 'sailboat').setDepth(-7.5).setFlipX(dir < 0);
    bob(b, 1.5, 1800);
    scene.tweens.add({ targets: b, x: x + dir * 60, duration: 30000 + Math.random() * 10000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', onYoyo: () => b.toggleFlipX() });
  }

  // The lighthouse on its islet off the north-east corner; its lamp is lit from dusk.
  const lh = scene.add.image(W + S * 0.4, S * 0.9, 'lighthouse', 0).setOrigin(0.5, 1).setDepth(-7.4);
  api.addLight(lh.x, lh.y - 50, 140, 0.6);
  let t = 0;
  return (dt: number) => {
    t -= dt;
    if (t > 0) return;
    t = 2;
    const h = new Date().getHours();
    const sky = gameStore.getState().settings.sky;
    lh.setFrame(sky === 'dusk' || sky === 'night' || (sky === 'auto' && (h >= 17 || h < 6)) ? 1 : 0);
  };
}

// ---------------- J · the pier: Tidewatch Deck ----------------

/** The loungers along the deck's front edge: three on the west side, three on the east, a lantern in the middle. */
const LOUNGERS = [14, 37, 60, 84, 107, 130];

/** The wide deck at the pier's end: six reclined fishing loungers, each with a rod out over the water. Sit back, study,
 *  and every so often a fish bites; the catch is counted and let go. The lantern is lit while anyone is out here. */
function pier(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  const L = (PIER_X - (PIER_DECK.w >> 1)) * TILE;
  const end = (api.pier.y1 + 1) * TILE;
  const seats = LOUNGERS.map((dx, i) => {
    const x = L + dx;
    const by = end - 4;
    scene.add.image(x, by, 'lounger', i < 3 ? 0 : 1).setOrigin(0.5, 1).setDepth(by - 14);
    api.block(x - 9, by - 8, 18, 6);
    const spot = { x, y: by - 2 };
    // The rod: from the holder out over the edge; the line and bobber show while someone sits here.
    const rod = scene.add.graphics().setDepth(by + 1);
    rod.lineStyle(1, 0x754c60, 1).lineBetween(x + 9, by - 16, x + 14, by + 10);
    const line = scene.add.graphics().setDepth(by + 1);
    const bob = { x: x + 15, y: by + 22 };
    const bobber = scene.add.circle(bob.x, bob.y, 2, 0xd85a5a).setStrokeStyle(1, 0xfbf3df).setDepth(by + 2).setVisible(false);
    // Where you stand to lie down and get up to: just behind the lounger, kept off the deck's rails.
    const standX = Math.min(Math.max(x, L + 20), L + PIER_DECK.w * TILE - 20);
    its.push({
      x: standX,
      y: by - 22,
      r: 10,
      label: 'Lie back and fish (and study)',
      seat: true,
      act: () => {
        if (api.partnerAt(spot.x, spot.y, 5, 5)) return toast('That lounger is taken. There are six on the deck.');
        api.sitOn(spot.x, spot.y, 'front', by - 13, standX, by - 22);
        if (!gameStore.getState().active) toast(`You lean back and cast out. ${hint.study[0].toUpperCase() + hint.study.slice(1)} to study while the line does the waiting: fish bite now and then.`);
      },
    });
    return { spot, line, bobber, bob, wait: 20 + Math.random() * 30 };
  });
  scene.add.image(L + 72, end - 6, 'book-crate').setOrigin(0.5, 1).setScale(0.6).setDepth(end - 6);
  const lantern = scene.add.image(L + 72, end - 14, 'lantern', 0).setOrigin(0.5, 1).setDepth(end - 5);
  const glow = api.addLight(lantern.x, lantern.y - 8, 70, 0.8);
  api.block(L + 66, end - 10, 12, 6);

  const meAt = (s: { x: number; y: number }) => api.sitting() && Math.abs(api.player().x - s.x) < 3 && Math.abs(api.player().y - s.y) < 3;
  const peerAt = (s: { x: number; y: number }) => peers.getState().list.some((p) => p.pose?.sitting && Math.abs(p.pose.x - s.x) < 6 && Math.abs(p.pose.y - s.y) < 6);
  /** A little note that floats up from the bobber and fades: the catch, without a toast over your study. */
  const float = (x: number, y: number, text: string) => {
    const t = scene.add
      .text(x, y, text, { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '6px', color: '#ffffff', stroke: '#2e2440', strokeThickness: 2 })
      .setOrigin(0.5, 1)
      .setResolution(6)
      .setDepth(9000);
    scene.tweens.add({ targets: t, y: y - 16, alpha: 0, delay: 1400, duration: 1200, onComplete: () => t.destroy() });
  };
  let t = 0;
  return (dt: number) => {
    let anyone = false;
    for (const s of seats) {
      const mine = meAt(s.spot);
      const here = mine || peerAt(s.spot);
      anyone ||= here;
      s.bobber.setVisible(here);
      s.line.clear();
      if (!here) continue;
      s.line.lineStyle(1, 0x2e2440, 0.7).lineBetween(s.spot.x + 14, s.spot.y + 14, s.bobber.x, s.bobber.y);
      s.wait -= dt;
      if (s.wait > 0) continue;
      // A bite: the bobber dips and a splash. Only your own line counts a catch.
      s.wait = 25 + Math.random() * 45;
      scene.tweens.add({ targets: s.bobber, y: s.bob.y + 3, duration: 120, yoyo: true, repeat: 2 });
      for (let i = 0; i < 6; i++) api.sparkle(s.bob.x - 4 + Math.random() * 8, s.bob.y, 0xd6f1ff, 10);
      if (!mine) continue;
      if (Math.random() < 0.25) {
        float(s.bob.x, s.bob.y - 4, 'it got away');
        continue;
      }
      const n = Number(localStorage.getItem(FISH_KEY) ?? 0) + 1;
      localStorage.setItem(FISH_KEY, String(n));
      const fish = say(FISH);
      float(s.bob.x, s.bob.y - 4, `${fish} · ${n} caught`);
      if (!gameStore.getState().active) toast(`You caught a ${fish}! ${n === 1 ? 'Your first catch.' : `That's ${n} catches so far.`} You let it go again.`);
    }
    t -= dt;
    if (t > 0) return;
    t = 0.5;
    lantern.setFrame(anyone ? 1 : 0);
    glow.setVisible(anyone);
  };
}

export const firstName = (n: string) => n.trim().split(/\s+/)[0] || 'Someone';

// ---------------- J · the shore walk ----------------

function walk(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  const x = WALK_SIGN.x * TILE + 8;
  const y = (WALK_SIGN.y + 1) * TILE;
  scene.add.image(x, y, 'sign').setOrigin(0.5, 1).setDepth(y - 2);
  api.block(x - 6, y - 6, 12, 6);
  const benches = TOWN_BENCHES.filter((b) => b.sea);
  its.push({
    x,
    y: WALK_PATH_Y * TILE + 8,
    r: 16,
    label: 'Read the sign',
    act: () => {
      const n = benches.filter((b) => someoneSittingAt('island', b.x * TILE + 16, b.y * TILE + 16, 16, 10)).length;
      toast(
        `Blossom Walk · ${benches.length} benches · ${n ? `${n} ${n === 1 ? 'person' : 'people'} sitting here` : 'quiet just now'}. The benches face the sea and are study seats. "Blossom Walk" is only a placeholder: the town can pick a real name on the noticeboard.`,
      );
    },
  });
}

// ---------------- J · into the mist ----------------

/** A vine arch in the top tree line with a lantern each side, and the mist past it. The lane runs as far as the mist has
 *  pulled back (one more stretch for every finished "Explore the mist" session), with Pip's paw prints leading in. */
function mist(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  const cx = (MIST_X + 1) * TILE;
  const ay = (MIST_ARCH_Y + 1) * TILE;
  scene.add.image(cx, ay + 2, 'mist-arch').setOrigin(0.5, 1).setDepth(2003);
  api.block(cx - 22, ay - 6, 6, 8);
  api.block(cx + 16, ay - 6, 6, 8);
  const lanterns = [cx - 28, cx + 28].map((lx) => scene.add.image(lx, ay + 2, 'lantern', 1).setOrigin(0.5, 1).setDepth(2003));
  for (const l of lanterns) api.addLight(l.x, l.y - 8, 40, 0.7);
  // Pip's tracks: little paw prints up the lane.
  const prints = scene.add.graphics().setDepth(-6);
  // The mist itself: a band right along the island's north edge, thick at the top and thinning towards the town in
  // hard dithered steps (as the design board draws it), so the trees up there fade into it. It pulls back as the
  // town clears the lane.
  const bandW = api.size.w + 2 * api.size.sea;
  const bandTop = -api.size.sea;
  const bandH = ay + 60 - bandTop;
  const band = scene.textures.exists('mist-band') ? (scene.textures.get('mist-band') as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas('mist-band', bandW, bandH)!;
  scene.add.image(bandTop, bandTop, 'mist-band').setOrigin(0).setDepth(2000);
  const paintBand = (edge: number) => {
    const ctx = band.getContext();
    const img = ctx.createImageData(bandW, bandH);
    for (let y = 0; y < bandH; y++) {
      const wy = y + bandTop;
      for (let x = 0; x < bandW; x++) {
        let k = 0.98 - (wy - (edge - 96)) / 96;
        k += 0.12 * Math.sin(x / 23 + wy / 17);
        k += (((x >> 1) + (wy >> 1)) % 2) * 0.07;
        k = Math.round(Math.max(0, Math.min(1, k)) * 5) / 5;
        if (!k) continue;
        const i = (y * bandW + x) * 4;
        img.data[i] = 232;
        img.data[i + 1] = 226;
        img.data[i + 2] = 246;
        img.data[i + 3] = Math.round(225 * k);
      }
    }
    ctx.putImageData(img, 0, 0);
    band.refresh();
  };
  const wisps: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < 14; i++)
    wisps.push(scene.add.image(Math.random() * api.size.w, 0, 'wisp').setDepth(2001).setAlpha(0.7).setScale(1.2));
  let wall: unknown = null;
  let shown = -1;
  const draw = () => {
    const steps = Math.min(MIST_MAX_STEPS, gameStore.getState().mistSteps);
    if (steps === shown) return;
    shown = steps;
    // The edge of the mist: just inside the arch at first, back to the island's top edge when all is cleared.
    const edgeRow = MIST_ARCH_Y - 1 - Math.round((steps * (MIST_ARCH_Y - 3)) / MIST_MAX_STEPS);
    const edge = (edgeRow + 1) * TILE;
    paintBand(edge);
    wisps.forEach((wp, i) => wp.setY(edge - 10 - (i % 4) * 16));
    prints.clear();
    prints.fillStyle(0x8f7a62, 0.55);
    for (let y = ay + 30; y > edge + 2; y -= 9) {
      const px = cx + (Math.floor(y / 9) % 2 ? -4 : 3);
      prints.fillCircle(px, y, 1.5);
      prints.fillCircle(px - 2, y - 3, 0.8);
      prints.fillCircle(px + 2, y - 3, 0.8);
    }
    if (wall) (wall as Phaser.GameObjects.Zone).destroy();
    wall = api.block(cx - TILE, edge - 4, 2 * TILE, 4);
  };
  draw();
  its.push({
    x: cx,
    y: ay + 12,
    r: 20,
    label: 'Look into the mist',
    act: () => bus.emit('open-mistwood'),
  });
  let t = 0;
  return (dt: number) => {
    for (const wp of wisps) {
      wp.x += dt * 6;
      if (wp.x > api.size.w + 40) wp.x = -40;
    }
    t -= dt;
    if (t > 0) return;
    t = 1;
    draw();
  };
}
