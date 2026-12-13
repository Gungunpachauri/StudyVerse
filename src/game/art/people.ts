import Phaser from 'phaser';
import { BASE_IDS, baseUrls, lookName, PERSON, personFrames, SEAT_POSES, seatFrames, type Dir, type Look, type SeatPose, type SheetName } from '../../logic/people';
import { composeLpc, composePerson, loadBase, loadImage, lpcUrl } from './personSheet';

// Player character textures, built on demand: only the looks in use are ever made.

export const personKey = (l: Look) => `person:${LPC_PEOPLE ? 'lpc:' : ''}${lookName(l)}`;
export const personAnim = (key: string, kind: 'idle' | 'walk', dir: Dir) => `${key}:${kind}-${dir}`;
export const seatAnim = (key: string, pose: SeatPose) => `${key}:seat-${pose}`;
const ROOT = import.meta.env.BASE_URL;

/**
 * The LPC characters on every device; `?people=classic` in the address (remembered on this device; `?people=lpc`
 * switches back) draws LimeZu's instead. They are built at twice the size and drawn at half scale (PERSON_SCALE), so
 * they stand exactly where LimeZu's do. Read once at load.
 */
export const LPC_PEOPLE = (() => {
  if (typeof window === 'undefined') return false;
  const asked = new URLSearchParams(window.location.search).get('people');
  if (asked === 'lpc' || asked === 'classic') localStorage.setItem('studyverse-people', asked);
  return localStorage.getItem('studyverse-people') !== 'classic';
})();
/** Texture pixels per world pixel of a character sheet. */
export const PERSON_K = LPC_PEOPLE ? 2 : 1;
export const PERSON_SCALE = 1 / PERSON_K;
const rawKey = (l: Look, name: string) => (LPC_PEOPLE ? `raw:lpc:${l.base}` : `raw:${l.base}:${name}`);

/** BootScene loads every base sheet with the rest of the art (8 small files), so any look can be built at once. */
export function preloadPeople(scene: Phaser.Scene) {
  for (const b of BASE_IDS) {
    if (LPC_PEOPLE) {
      scene.load.image(`raw:lpc:${b}`, lpcUrl(ROOT, { base: b, hair: 'orig', top: 'orig' }));
      continue;
    }
    const u = baseUrls(ROOT, b);
    for (const [name, url] of Object.entries(u)) scene.load.image(`raw:${b}:${name}`, url);
  }
}

/** Builds a look now if its base sheets are already loaded; returns its texture key. */
export function buildPerson(game: Phaser.Game, l: Look): string | null {
  const key = personKey(l);
  if (game.textures.exists(key)) return key;
  if (LPC_PEOPLE) {
    if (!game.textures.exists(rawKey(l, ''))) return null;
    add(game, key, composeLpc(game.textures.get(rawKey(l, '')).getSourceImage() as HTMLImageElement, l));
    return key;
  }
  const names = Object.keys(baseUrls(ROOT, l.base)) as SheetName[];
  if (!names.every((n) => game.textures.exists(`raw:${l.base}:${n}`))) return null;
  const src = Object.fromEntries(names.map((n) => [n, game.textures.get(`raw:${l.base}:${n}`).getSourceImage() as HTMLImageElement]));
  add(game, key, composePerson(src as Parameters<typeof composePerson>[0], l));
  return key;
}

/**
 * The sleeping frame (PERSON.lie), drawn from the standing face: the head laid on the pillow with its chin at the frame's
 * bottom, and the eyes closed (eye pixels painted over with skin, a dark line where the lids meet). Both character sets
 * get it this way: one's own lying frame has open eyes, the other has none.
 */
function drawSleeper(canvas: HTMLCanvasElement) {
  const K = PERSON_K;
  const [w, h] = [PERSON.w * K, PERSON.h * K];
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const frame = (i: number) => [(i % PERSON.cols) * w, Math.floor(i / PERSON.cols) * h] as const;
  const [sx, sy] = frame(personFrames('idle', 'down')[0]);
  const [lx, ly] = frame(PERSON.lie);
  // Where the chin is in the standing frame (world pixels from its top).
  const chin = (LPC_PEOPLE ? 18 : 22) * K;
  ctx.clearRect(lx, ly, w, h);
  ctx.drawImage(canvas, sx, sy, w, chin, lx, ly + h - chin, w, chin);

  const img = ctx.getImageData(lx, ly + h - chin, w, chin);
  const d = img.data;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const rgb = (i: number) => (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
  const luma = (i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  // The face band: the rows just above the chin. The most common light colour in its middle is the skin.
  const band0 = chin - 7 * K;
  const count = new Map<number, number>();
  let dark = -1;
  let darkL = 999;
  for (let y = 0; y < chin; y++)
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      if (d[i + 3] < 200) continue;
      if (luma(i) < darkL) [darkL, dark] = [luma(i), i];
      // Skin is a warm tone (red over green over blue); hair of any colour in the bangs is not counted.
      if (y >= band0 && x >= w / 3 && x < (2 * w) / 3 && luma(i) > 90 && d[i] > d[i + 1] && d[i + 1] > d[i + 2]) count.set(rgb(i), (count.get(rgb(i)) ?? 0) + 1);
    }
  const skin = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (skin === undefined || dark < 0) return ctx.putImageData(img, lx, ly + h - chin);
  const isSkin = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < chin && d[at(x, y) + 3] > 200 && rgb(at(x, y)) === skin;
  const reach = 3 * K;
  const eyes: [number, number][] = [];
  // Eyes sit in the lowest rows of the face (above them are bangs): anything there that is not skin, with skin on both
  // sides of it, is an eye.
  for (let y = chin - (LPC_PEOPLE ? 5 : 4) * K; y < chin; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = at(x, y);
      if (d[i + 3] < 200 || rgb(i) === skin) continue;
      let left = false;
      let right = false;
      for (let k = 1; k <= reach; k++) {
        left ||= isSkin(x - k, y);
        right ||= isSkin(x + k, y);
      }
      if (left && right) eyes.push([x, y]);
    }
  const [sr, sg, sb] = [(skin >> 16) & 255, (skin >> 8) & 255, skin & 255];
  const [dr, dg, db] = [d[dark], d[dark + 1], d[dark + 2]];
  for (const [x, y] of eyes) d.set([sr, sg, sb, 255], at(x, y));
  // Closed lids: a dark line along the bottom row of each eye, one pixel wider so it reads as a curve.
  const lowest = new Map<number, number>();
  for (const [x, y] of eyes) lowest.set(x, Math.max(lowest.get(x) ?? 0, y));
  for (const [x, y] of lowest) {
    d.set([dr, dg, db, 255], at(x, y));
    if (!lowest.has(x + 1) && isSkin(x + 1, y)) d.set([dr, dg, db, 255], at(x + 1, y));
  }
  ctx.putImageData(img, lx, ly + h - chin);
}

function add(game: Phaser.Game, key: string, canvas: HTMLCanvasElement) {
  drawSleeper(canvas);
  const tex = game.textures.addCanvas(key, canvas);
  if (!tex) return;
  const K = PERSON_K;
  const [w, h, wide] = [PERSON.w * K, PERSON.h * K, PERSON.wide * K];
  for (let i = 0; i < PERSON.cols * PERSON.gridRows; i++) tex.add(i, 0, (i % PERSON.cols) * w, Math.floor(i / PERSON.cols) * h, w, h);
  for (let i = 0; i < 24; i++) tex.add(`wide${i}`, 0, (i % 12) * wide, PERSON.gridRows * h + Math.floor(i / 12) * wide, wide, wide);
  for (const pose of SEAT_POSES) game.anims.create({ key: seatAnim(key, pose), frames: seatFrames(pose).map((frame) => ({ key, frame })), frameRate: 3, repeat: -1 });
  for (const dir of ['down', 'left', 'right', 'up'] as Dir[]) {
    game.anims.create({ key: personAnim(key, 'idle', dir), frames: personFrames('idle', dir).map((frame) => ({ key, frame })), frameRate: 6, repeat: -1 });
    game.anims.create({ key: personAnim(key, 'walk', dir), frames: personFrames('walk', dir).map((frame) => ({ key, frame })), frameRate: 10, repeat: -1 });
  }
}

/** Resolves with the texture key once the look is ready (loading the base sheets if BootScene did not). */
export async function ensurePerson(game: Phaser.Game, l: Look): Promise<string> {
  const ready = buildPerson(game, l);
  if (ready) return ready;
  const key = personKey(l);
  if (LPC_PEOPLE) {
    const img = await loadImage(lpcUrl(ROOT, l));
    if (!game.textures.exists(key)) add(game, key, composeLpc(img, l));
    return key;
  }
  const src = await loadBase(ROOT, l);
  if (!game.textures.exists(key)) add(game, key, composePerson(src, l));
  return key;
}
