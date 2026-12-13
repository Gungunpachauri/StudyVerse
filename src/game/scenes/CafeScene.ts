import Phaser from 'phaser';
import { TILE } from '../../config';
import { bus } from '../events';
import { gameStore } from '../../store/store';
import { studyPlace } from '../studyPlace';
import { WorldScene, type Interactable } from './WorldScene';
import type { SkyPhase } from '../sky';
import { CAFE_ROOM } from '../art/generate';
import { placeFurniture, ON_WALL, RUG, type Piece } from '../world/furniture';
import { OUTDOORS } from './outdoors';
import { nameBoard } from '../world/signs';
import { ensurePerson, personAnim, PERSON_SCALE } from '../art/people';

const { cols, rows, windows } = CAFE_ROOM;
const W = cols * TILE;
const H = rows * TILE;
const DOOR = { x: CAFE_ROOM.door, y: rows - 1 };

/** A booth against the west wall: a high-backed bench, its table, and the bench facing it. Four seats. */
const booth = (x: number, y: number): Piece[] => [
  { item: 'boothBench', x, y, block: [x, y + 2, 36, 14] },
  { item: 'boothTable', x, y: y + 18, block: [x + 2, y + 24, 32, 10] },
  { item: 'boothBenchBack', x, y: y + 34, block: [x, y + 42, 36, 8] },
];
type Bistro = 'bistroTable' | 'bistroTableStudy';
/** A round marble bistro table (with cake, or a laptop to study) and a stool either side. */
const bistroStools = (tx: number, ty: number, item: Bistro = 'bistroTable'): Piece[] => [
  { item, x: tx, y: ty, block: [tx + 3, ty + 12, 20, 14] },
  { item: 'stoolR', x: tx - 18, y: ty + 12 },
  { item: 'stoolL', x: tx + 28, y: ty + 12 },
];
/** A bistro table between two rose side chairs. */
const bistroChairs = (tx: number, ty: number, item: Bistro = 'bistroTable'): Piece[] => [
  { item, x: tx, y: ty, block: [tx + 3, ty + 12, 20, 14] },
  // Chair feet on the same floor line as the table's foot, so the seats come level with the table top.
  { item: 'roseChairRight', x: tx - 16, y: ty - 5, block: [tx - 15, ty + 15, 14, 10] },
  { item: 'roseChairLeft', x: tx + 26, y: ty - 5, block: [tx + 27, ty + 15, 14, 10] },
];

/** Where the booths and the counter are. */
const BOOTHS = { x: 18, y: 52 };
const COUNTER = { x: 96, y: 30 };

const FURNITURE: Piece[] = [
  // The back wall: the menu board on the left, the counter in the middle with the sign and shelf above it,
  // the pastry case and coffee sacks on the right.
  { item: 'flowerBox', x: 22, y: 25, depth: ON_WALL },
  { item: 'flowerBox', x: 246, y: 25, depth: ON_WALL },
  { item: 'menuBoard', x: 50, y: 6, depth: ON_WALL },
  { item: 'cafeCounter', x: COUNTER.x, y: COUNTER.y, block: [96, 56, 112, 18] },
  { item: 'cafeSign', x: 104, y: 4, depth: ON_WALL },
  { item: 'cafeShelf', x: 148, y: 8, depth: ON_WALL },
  { item: 'bunting', x: 196, y: 0, depth: ON_WALL },
  { item: 'pastryCase', x: 208, y: 40, block: [208, 58, 40, 12] },
  { item: 'coffeeSacks', x: 258, y: 50, block: [258, 62, 26, 8] },
  { item: 'hangingPlant', x: 274, y: 2, depth: ON_WALL },
  // Two red booths down the west wall.
  ...booth(BOOTHS.x, BOOTHS.y),
  ...booth(BOOTHS.x, BOOTHS.y + 58),
  // The middle: bistro tables between rose chairs (one set up for studying), and one with stools by the door.
  ...bistroChairs(90, 92),
  ...bistroChairs(160, 92, 'bistroTableStudy'),
  ...bistroChairs(238, 86, 'bistroTableStudy'),
  ...bistroStools(90, 134),
  // The lounge: two rose sofas facing each other across a coffee table.
  { item: 'roseSofaL', x: 190, y: 116, block: [190, 132, 31, 30] },
  { item: 'coffeeTable', x: 223, y: 136, block: [224, 144, 30, 6] },
  { item: 'roseSofaR', x: 256, y: 116, block: [256, 132, 31, 30] },
  { item: 'doormat', x: 140, y: 158, depth: RUG },
  { item: 'plantTall', x: 16, y: 150, block: [17, 172, 14, 9] },
];

/**
 * The town café: a cosy place to hang out, chat and study together. Start a session at any table (or anywhere in the
 * room: you sit down at the nearest free seat) and you focus right here, with a drink, instead of in the library.
 */
export class CafeScene extends WorldScene {
  private glass: Phaser.GameObjects.Image[] = [];
  private leaving = false;
  private petIt!: Interactable;

  constructor() {
    super('Cafe');
  }

  protected fixedCamera() {
    return true;
  }

  protected indoorTint() {
    return this.phase === 'night' ? 0xd8c0d0 : 0xfff0dc;
  }

  create() {
    this.leaving = false;
    this.glass = [];
    this.add.image(0, 0, 'cafe-room').setOrigin(0).setDepth(-10);
    for (const [x, y] of windows) this.glass.push(this.add.image(x + 2, y + 2, 'window', 0).setOrigin(0).setDepth(-9));

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    placeFurniture(this, FURNITURE, block);
    // Name plates: under the menu board, and on the counter's front where you order.
    nameBoard(this, 74, 47, "Today's Pours", { style: 'chalk', size: 5, depth: ON_WALL + 1 });
    nameBoard(this, COUNTER.x + 56, COUNTER.y + 38, 'Order at the Kettle', { style: 'rose', size: 5, depth: COUNTER.y + 45 });
    block(0, 0, W, CAFE_ROOM.wallRows * TILE); // back wall
    block(0, 0, TILE, H); // left wall
    block(W - TILE, 0, TILE, H); // right wall
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE); // front wall, left of the door
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE); // front wall, right of the door

    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    for (const [x, y] of windows) this.addLight(x + 12, y + 9, 40, 0.25);
    this.addLight(37, 16, 50, 0.4);
    this.addLight(261, 16, 50, 0.4);
    this.addLight(160, 40, 60, 0.35);

    // Bea the barista behind the counter (the same kind of character as everyone else).
    const bea = this.add.sprite(160, 54, '__DEFAULT').setOrigin(0.5, 1).setScale(PERSON_SCALE).setDepth(54);
    ensurePerson(this.game, { base: 'amelia', hair: 'ginger', top: 'pink' })
      .then((key) => bea.active && bea.setTexture(key, 0).play(personAnim(key, 'idle', 'down')))
      .catch(() => {});

    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.interactables = [
      { x: 156, y: 84, r: 24, label: 'Order at the Kettle (talk to Bea)', act: () => this.order() },
      ...this.seatsFor(FURNITURE),
    ];

    // Starting a focus session: study here, at your seat (or the nearest free one). Back mid-session (after a
    // reload): sit where you were.
    const place = studyPlace();
    this.studyAnywhere(place.scene === 'Cafe' ? place : undefined);
    this.refitCamera(W, H);
    bus.emit('scene', 'cafe');
  }

  protected studyElsewhere() {
    this.leave('Library');
  }

  protected onSeated() {
    if (!gameStore.getState().active) bus.emit('toast', 'A cosy spot. Press Study now to focus right here.');
  }

  private order() {
    bus.emit('open-cafe-menu');
    this.hearts(this.player.x, this.player.y - 26, 0xffd36e, 3);
    for (let i = 0; i < 4; i++) this.sparkle(112 + Math.random() * 20, 32, 0xf0ece6, 14);
  }

  private leave(to: typeof OUTDOORS | 'Library') {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 42, 26, 16);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(to, { from: 'cafe' }));
  }

  protected onSky(phase: SkyPhase) {
    this.glass.forEach((g) => g.setFrame(phase === 'day' ? 0 : phase === 'dusk' ? 1 : 2));
  }

  protected assistDoor(vx: number, vy: number, dt: number) {
    const cx = DOOR.x * TILE + 8;
    const row = Math.floor((this.player.y - 1) / TILE);
    if (vy > 0 && Math.abs(vx) < 0.6 && row === DOOR.y - 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
  }

  protected tick() {
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    if (!this.sitting && !this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y && Math.abs(this.player.x - (DOOR.x * TILE + 8)) < 10) this.leave(OUTDOORS);
  }
}
