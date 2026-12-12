import Phaser from 'phaser';
import { BASE_IDS, baseUrls, lookName, PERSON, personFrames, SEAT_POSES, seatFrames, type Dir, type Look, type SeatPose, type SheetName } from '../../logic/people';
import { composeLpc, composePerson, loadBase, loadImage, lpcUrl } from './personSheet';

// Player character textures, built on demand: only the looks in use are ever made.

export const personKey = (l: Look) => `person:${LPC_PEOPLE ? 'lpc:' : ''}${lookName(l)}`;
export const personAnim = (key: string, kind: 'idle' | 'walk', dir: Dir) => `${key}:${kind}-${dir}`;
export const seatAnim = (key: string, pose: SeatPose) => `${key}:seat-${pose}`;
const ROOT = import.meta.env.BASE_URL;

/**
 * Art experiment: `?people=lpc` in the address (remembered on this device; `?people=classic` switches back) draws the
 * LPC characters instead of LimeZu's. They are built at twice the size and drawn at half scale (PERSON_SCALE), so they
 * stand exactly where today's do. Read once at load.
 */
export const LPC_PEOPLE = (() => {
  if (typeof window === 'undefined') return false;
  const asked = new URLSearchParams(window.location.search).get('people');
  if (asked === 'lpc' || asked === 'classic') localStorage.setItem('studyverse-people', asked);
  return localStorage.getItem('studyverse-people') === 'lpc';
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

function add(game: Phaser.Game, key: string, canvas: HTMLCanvasElement) {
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
