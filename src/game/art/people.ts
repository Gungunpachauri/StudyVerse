import Phaser from 'phaser';
import { BASE_IDS, baseUrls, lookName, PERSON, personFrames, SEAT_POSES, seatFrames, type Dir, type Look, type SeatPose, type SheetName } from '../../logic/people';
import { composePerson, loadBase } from './personSheet';

// Player character textures, built on demand: only the looks in use are ever made.

export const personKey = (l: Look) => `person:${lookName(l)}`;
export const personAnim = (key: string, kind: 'idle' | 'walk', dir: Dir) => `${key}:${kind}-${dir}`;
export const seatAnim = (key: string, pose: SeatPose) => `${key}:seat-${pose}`;
const ROOT = import.meta.env.BASE_URL;

/** BootScene loads every base sheet with the rest of the art (8 small files), so any look can be built at once. */
export function preloadPeople(scene: Phaser.Scene) {
  for (const b of BASE_IDS) {
    const u = baseUrls(ROOT, b);
    for (const [name, url] of Object.entries(u)) scene.load.image(`raw:${b}:${name}`, url);
  }
}

/** Builds a look now if its base sheets are already loaded; returns its texture key. */
export function buildPerson(game: Phaser.Game, l: Look): string | null {
  const key = personKey(l);
  if (game.textures.exists(key)) return key;
  const names = Object.keys(baseUrls(ROOT, l.base)) as SheetName[];
  if (!names.every((n) => game.textures.exists(`raw:${l.base}:${n}`))) return null;
  const src = Object.fromEntries(names.map((n) => [n, game.textures.get(`raw:${l.base}:${n}`).getSourceImage() as HTMLImageElement]));
  add(game, key, composePerson(src as Parameters<typeof composePerson>[0], l));
  return key;
}

function add(game: Phaser.Game, key: string, canvas: HTMLCanvasElement) {
  const tex = game.textures.addCanvas(key, canvas);
  if (!tex) return;
  for (let i = 0; i < PERSON.cols * PERSON.gridRows; i++) tex.add(i, 0, (i % PERSON.cols) * PERSON.w, Math.floor(i / PERSON.cols) * PERSON.h, PERSON.w, PERSON.h);
  for (let i = 0; i < 24; i++) tex.add(`wide${i}`, 0, (i % 12) * PERSON.wide, (PERSON.gridRows + Math.floor(i / 12)) * PERSON.h, PERSON.wide, PERSON.h);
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
  const src = await loadBase(ROOT, l);
  if (!game.textures.exists(key)) add(game, key, composePerson(src, l));
  return key;
}
