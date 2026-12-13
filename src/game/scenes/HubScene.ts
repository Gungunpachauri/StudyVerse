import Phaser from 'phaser';
import { hint } from '../hints';
import { TILE } from '../../config';
import { bus } from '../events';
import { gameStore } from '../../store/store';
import { peers } from '../../net/peers';
import { studyPlace } from '../studyPlace';
import { WorldScene, type Interactable } from './WorldScene';
import type { SkyPhase } from '../sky';
import { HUB_ROOM } from '../art/generate';
import { placeFurniture, ON_WALL, RUG, type Piece } from '../world/furniture';
import { OUTDOORS } from './outdoors';
import { nameBoard, type SignStyle } from '../world/signs';

const { cols, rows, windows } = HUB_ROOM;
const W = cols * TILE;
const H = rows * TILE;
const DOOR = { x: HUB_ROOM.door, y: rows - 1 };

// The plan (design board 04): the long table on a sage rug in the north-west, a round table with sunny chairs, five
// study carrels along the back wall, pale desks for two with lilac chairs, pastel lockers and a water cooler on the
// west wall, a sofa nook on a blue rug, a row of plants and the armchair lounge on a lavender rug in the south-east,
// the check-in post by the door, and the planning board and pin wall on the back wall.

/** The study carrels: five nooks in a row along the back wall, a light on each. */
const CARREL = { x: 302, y: 40, n: 5 };
const carrels = Array.from({ length: CARREL.n }, (_, i) => ({ x: CARREL.x + i * 32, y: CARREL.y }));

const LONG = { x: 40, y: 72 };
const ROUND = { x: 232, y: 72 };
const PAIRS: [number, number][] = [
  [180, 150],
  [302, 130],
];
const LOCKERS = { x: 20, y: 150, w: 80, h: 40 };
const KIOSK = { x: 206, y: 236 };
const CORK = { x: 214, y: 10, w: 44, h: 26 };
const BOARD = { x: 94, y: 8 };
const RUGS: { x: number; y: number; w: number; h: number; fill: number; edge: number }[] = [
  { x: 18, y: 50, w: 198, h: 64, fill: 0xa9c79a, edge: 0x6f9a5f },
  { x: 18, y: 204, w: 116, h: 56, fill: 0xa9cfe0, edge: 0x6f9fb8 },
  { x: 354, y: 196, w: 112, h: 66, fill: 0xd6cdee, edge: 0x9a8cc6 },
];

const FURNITURE: Piece[] = [
  // The back wall: the planning board, the clock, plants under the windows.
  { item: 'studyBoard', x: BOARD.x, y: BOARD.y, depth: ON_WALL },
  { item: 'clock', x: 334, y: 14, depth: ON_WALL },
  { item: 'flowerBox', x: 54, y: 25, depth: ON_WALL },
  { item: 'flowerBox', x: 182, y: 25, depth: ON_WALL },
  // Study carrels.
  ...carrels.map(({ x, y }): Piece => ({ item: 'carrel', x, y, block: [x, y + 20, 32, 14] })),
  // A round cushioned stool in each nook, so whoever studies there sits on something.
  ...carrels.map(({ x, y }): Piece => ({ item: 'nookStool', x: x + 8, y: y + 34, depth: y + 36 })),
  // The long table: three pale tables in a row, four sage chairs behind and one at each end.
  ...[0, 1, 2].map((i): Piece => ({ item: 'paleTable', x: LONG.x + i * 48, y: LONG.y, ...(i === 0 ? { block: [LONG.x, LONG.y + 10, 144, 20] as [number, number, number, number] } : {}) })),
  ...[0, 1, 2, 3].map((i): Piece => ({ item: 'sageChairDown', x: LONG.x + 12 + i * 36, y: LONG.y - 14 })),
  { item: 'sageChairRight', x: LONG.x - 16, y: LONG.y + 4, block: [LONG.x - 15, LONG.y + 24, 14, 10] },
  { item: 'sageChairLeft', x: LONG.x + 144, y: LONG.y + 4, block: [LONG.x + 145, LONG.y + 24, 14, 10] },
  { item: 'laptop', x: LONG.x + 30, y: LONG.y + 2, depth: LONG.y + 33 },
  { item: 'notebooks', x: LONG.x + 96, y: LONG.y + 6, depth: LONG.y + 33 },
  // The round table: sunny chairs on three sides.
  { item: 'sunChairDown', x: ROUND.x + 8, y: ROUND.y - 16 },
  { item: 'paleRoundTable', x: ROUND.x, y: ROUND.y, block: [ROUND.x + 2, ROUND.y + 12, 28, 16] },
  { item: 'sunChairRight', x: ROUND.x - 18, y: ROUND.y + 2, block: [ROUND.x - 17, ROUND.y + 22, 14, 10] },
  { item: 'sunChairLeft', x: ROUND.x + 34, y: ROUND.y + 2, block: [ROUND.x + 35, ROUND.y + 22, 14, 10] },
  // Desks for two: a pale table between two lilac chairs.
  ...PAIRS.flatMap(([x, y]): Piece[] => [
    { item: 'paleTable', x, y, block: [x, y + 10, 48, 20] },
    { item: 'lilacChairRight', x: x - 16, y: y + 4, block: [x - 15, y + 24, 14, 10] },
    { item: 'lilacChairLeft', x: x + 48, y: y + 4, block: [x + 49, y + 24, 14, 10] },
    { item: 'notebooks', x: x + 18, y: y + 6, depth: y + 33 },
  ]),
  { item: 'waterCooler', x: 106, y: 160, block: [106, 178, 12, 12] },
  // The sofa nook on the blue rug.
  { item: 'sofaGrey', x: 26, y: 210, block: [26, 228, 48, 14] },
  { item: 'sofaGrey', x: 80, y: 210, block: [80, 228, 48, 14] },
  { item: 'coffeeTable', x: 60, y: 246, block: [61, 254, 30, 6] },
  // A row of plants, then the armchair lounge on the lavender rug.
  ...[360, 378, 396, 414, 432, 450].map((x): Piece => ({ item: 'bushPlant', x, y: 158, block: [x + 2, 180, 14, 8] })),
  { item: 'armchair', x: 362, y: 206, block: [364, 222, 28, 14] },
  { item: 'armchair', x: 398, y: 206, block: [400, 222, 28, 14] },
  { item: 'armchair', x: 434, y: 206, block: [436, 222, 28, 14] },
  { item: 'coffeeTable', x: 396, y: 246, block: [397, 254, 30, 6] },
  { item: 'palm', x: 268, y: 236, block: [270, 258, 18, 8] },
  { item: 'plantTall', x: 450, y: 46, block: [451, 68, 14, 9] },
];

/**
 * The Study Hub: the town's study hall. Focus booths for heads-down work, tables for two, four and six for studying
 * together, a chalkboard to plan group sessions, a cork board, lockers, a break sofa and a check-in kiosk.
 */
export class HubScene extends WorldScene {
  private glass: Phaser.GameObjects.Image[] = [];
  private leaving = false;
  private petIt!: Interactable;
  private boothLights: Phaser.GameObjects.Arc[] = [];
  private plates: { text: Phaser.GameObjects.Text; r: [number, number, number, number]; seats: number }[] = [];
  private hubTimer = 0;

  constructor() {
    super('Hub');
  }

  protected fixedCamera() {
    return true;
  }

  protected indoorTint() {
    return this.phase === 'night' ? 0xd0d0c8 : 0xf6fff0;
  }

  create() {
    this.leaving = false;
    this.glass = [];
    this.boothLights = [];
    this.plates = [];
    this.add.image(0, 0, 'hub-room').setOrigin(0).setDepth(-10);
    for (const [x, y] of windows) this.glass.push(this.add.image(x + 2, y + 2, 'window', 0).setOrigin(0).setDepth(-9));

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    placeFurniture(this, FURNITURE, block);
    this.drawFixtures(block);
    block(0, 0, W, HUB_ROOM.wallRows * TILE);
    block(0, 0, TILE, H);
    block(W - TILE, 0, TILE, H);
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE);
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE);

    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    for (const [x, y] of windows) this.addLight(x + 12, y + 9, 40, 0.25);
    for (const c of carrels) this.addLight(c.x + 22, c.y + 14, 26, 0.4);
    this.addLight(LONG.x + 72, LONG.y + 10, 70, 0.35);
    this.addLight(410, 220, 60, 0.35);

    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.interactables = [
      { x: BOARD.x + 40, y: 54, r: 22, label: "Read the Rally Board (what's on now)", act: () => bus.emit('open-notices', 'rally') },
      { x: CORK.x + CORK.w / 2, y: 54, r: 18, label: 'Read the Pin Wall', act: () => bus.emit('open-notices', 'pinwall') },
      { x: KIOSK.x + 8, y: KIOSK.y + 30, r: 18, label: 'Tap in at the Hello Post', act: () => this.checkIn() },
      { x: LOCKERS.x + LOCKERS.w / 2, y: LOCKERS.y + LOCKERS.h + 8, r: 24, label: 'Open your cubby (your bag)', act: () => bus.emit('open-shop') },
      ...this.seatsFor(FURNITURE),
    ];

    const place = studyPlace();
    this.studyAnywhere(place.scene === 'Hub' ? place : undefined);
    this.refitCamera(W, H);
    bus.emit('scene', 'hub');
  }

  /** The pieces no pack has: the floor wash and rugs, carrel lights, cubbies, the check-in post, the pin wall, name boards and plates. */
  private drawFixtures(block: (x: number, y: number, w: number, h: number) => void) {
    const PLUM = 0x754c60;
    // A pale wash over the planks (the design's light floor), then the three rugs.
    this.add.rectangle(TILE, HUB_ROOM.wallRows * TILE, W - 2 * TILE, H - (HUB_ROOM.wallRows + 1) * TILE, 0xfff6e2, 0.35).setOrigin(0).setDepth(-9.5);
    for (const r of RUGS) {
      this.add.rectangle(r.x, r.y, r.w, r.h, r.fill).setOrigin(0).setStrokeStyle(2, r.edge).setDepth(RUG - 0.5);
      this.add.rectangle(r.x + 4, r.y + 4, r.w - 8, r.h - 8).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.5).setDepth(RUG - 0.4);
    }
    // A light on each carrel: green when free, gold when someone is in.
    for (const c of carrels) this.boothLights.push(this.add.circle(c.x + 26, c.y + 2, 2, 0x8fd08a).setStrokeStyle(1, PLUM).setDepth(c.y + 40));
    // Cubbies: five pastel doors, each with a little name card and a handle.
    const doors = [0x9fd0a8, 0xa9cfe0, 0xf3e08a, 0xa9d8b8, 0xc8daf0];
    doors.forEach((col, i) => {
      const x = LOCKERS.x + i * 16;
      this.add.rectangle(x, LOCKERS.y, 16, LOCKERS.h, col).setOrigin(0).setStrokeStyle(1, PLUM).setDepth(LOCKERS.y + LOCKERS.h);
      this.add.rectangle(x + 4, LOCKERS.y + 6, 8, 4, 0xfbf3df).setOrigin(0).setDepth(LOCKERS.y + LOCKERS.h + 0.1);
      this.add.rectangle(x + 11, LOCKERS.y + 20, 2, 4, PLUM).setOrigin(0).setDepth(LOCKERS.y + LOCKERS.h + 0.1);
    });
    block(LOCKERS.x, LOCKERS.y + 22, LOCKERS.w, LOCKERS.h - 22);
    // The check-in post: a small screen on a stand.
    this.add.rectangle(KIOSK.x + 6, KIOSK.y + 12, 4, 16, PLUM).setOrigin(0).setDepth(KIOSK.y + 28);
    this.add.rectangle(KIOSK.x, KIOSK.y, 16, 13, 0x2e2440).setOrigin(0).setStrokeStyle(1, PLUM).setDepth(KIOSK.y + 28.1);
    this.add.rectangle(KIOSK.x + 3, KIOSK.y + 3, 10, 7, 0x9bd4c3).setOrigin(0).setDepth(KIOSK.y + 28.2);
    block(KIOSK.x + 2, KIOSK.y + 20, 12, 8);
    // The pin wall: a cork board with pinned notes.
    this.add.rectangle(CORK.x, CORK.y, CORK.w, CORK.h, 0xc49a6c).setOrigin(0).setStrokeStyle(2, PLUM).setDepth(ON_WALL);
    const notes: [number, number, number][] = [
      [4, 4, 0xfbf3df],
      [18, 6, 0xeae178],
      [30, 3, 0x9bd4c3],
      [8, 14, 0xf2d4c4],
      [24, 15, 0xfbf3df],
    ];
    for (const [nx, ny, c] of notes) {
      this.add.rectangle(CORK.x + nx, CORK.y + ny, 10, 8, c).setOrigin(0).setDepth(ON_WALL + 0.1);
      this.add.rectangle(CORK.x + nx + 4, CORK.y + ny, 2, 2, 0xd97f8a).setOrigin(0).setDepth(ON_WALL + 0.2);
    }
    // Name plates under the boards, and on the two things you couldn't guess: the cubbies hold your bag, the post checks you in.
    const name = (x: number, y: number, text: string, style: SignStyle = 'mint') => nameBoard(this, x, y, text, { style, depth: ON_WALL + 1, size: 5 });
    name(BOARD.x + 40, 47, 'Rally Board', 'chalk');
    name(CORK.x + CORK.w / 2, 47, 'Pin Wall', 'wood');
    nameBoard(this, LOCKERS.x + LOCKERS.w / 2, LOCKERS.y + 1, 'Cubbies', { style: 'mint', size: 5, depth: LOCKERS.y + LOCKERS.h + 1 });
    nameBoard(this, KIOSK.x + 8, KIOSK.y - 1, 'Hello Post', { style: 'mint', size: 5, depth: KIOSK.y + 29 });
    // Occupancy plates: shown while anyone sits at that table.
    const plateAt = (x: number, y: number, r: [number, number, number, number], seats: number) => this.plates.push({ text: this.plate(x, y, '', 0xfbf3df), r, seats });
    plateAt(LONG.x + 72, LONG.y - 18, [LONG.x - 20, LONG.y - 20, 186, 60], 6);
    plateAt(ROUND.x + 16, ROUND.y - 20, [ROUND.x - 22, ROUND.y - 22, 76, 60], 3);
    for (const [x, y] of PAIRS) plateAt(x + 24, y - 6, [x - 20, y - 6, 88, 44], 2);
  }

  private plate(x: number, y: number, text: string, bg: number) {
    return this.add
      .text(x, y, text, { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '6px', color: '#231520', backgroundColor: `#${bg.toString(16).padStart(6, '0')}` })
      .setPadding(2, 1, 2, 1)
      .setOrigin(0.5, 1)
      .setResolution(4)
      .setDepth(8400)
      .setVisible(false);
  }

  /** Feet of everyone sitting in the hub right now (me and the others). */
  private sitters(): { x: number; y: number }[] {
    const out = peers
      .getState()
      .list.filter((p) => p.pose?.sitting && p.pose.scene === 'hub')
      .map((p) => ({ x: p.pose!.x, y: p.pose!.y }));
    if (this.sitting) out.push({ x: this.player.x, y: this.player.y });
    return out;
  }

  private checkIn() {
    const n = this.sitters().length;
    const today = gameStore.getState().sessions.filter((s) => new Date(s.startedAt).toDateString() === new Date().toDateString()).length;
    bus.emit('toast', `Checked in. ${n ? `${n} studying here now.` : 'Nobody is studying here yet: pick any seat.'} You've done ${today} session${today === 1 ? '' : 's'} today.`);
    this.sparkle(KIOSK.x + 8, KIOSK.y + 4, 0x9bd4c3, 6);
  }

  protected studyElsewhere() {
    this.leave('Library');
  }

  protected onSeated() {
    if (!gameStore.getState().active) bus.emit('toast', `A good spot. To study right here, ${hint.study}.`);
  }

  private leave(to: typeof OUTDOORS | 'Library') {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 30, 40, 26);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(to, { from: 'hub' }));
  }

  protected onSky(phase: SkyPhase) {
    this.glass.forEach((g) => g.setFrame(phase === 'day' ? 0 : phase === 'dusk' ? 1 : 2));
  }

  protected assistDoor(vx: number, vy: number, dt: number) {
    const cx = DOOR.x * TILE + 8;
    const row = Math.floor((this.player.y - 1) / TILE);
    if (vy > 0 && Math.abs(vx) < 0.6 && row === DOOR.y - 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
  }

  protected tick(dt: number) {
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    if (!this.sitting && !this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y && Math.abs(this.player.x - (DOOR.x * TILE + 8)) < 10) this.leave(OUTDOORS);
    this.hubTimer -= dt;
    if (this.hubTimer > 0) return;
    this.hubTimer = 0.5;
    const who = this.sitters();
    const inRect = (p: { x: number; y: number }, [x, y, w, h]: number[]) => p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
    // Booth lights: green when free, gold when someone is in.
    carrels.forEach((c, i) => this.boothLights[i]?.setFillStyle(who.some((p) => inRect(p, [c.x, c.y + 30, 32, 24])) ? 0xeae178 : 0x8fd08a));
    for (const pl of this.plates) {
      const n = who.filter((p) => inRect(p, pl.r)).length;
      pl.text.setVisible(n > 0);
      if (n) pl.text.setText(`${n} of ${pl.seats}`);
    }
  }
}
