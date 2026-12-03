import Phaser from 'phaser';
import { TILE } from '../../config';
import { bus } from '../events';
import { gameStore, subjectById } from '../../store/store';
import { WorldScene } from './WorldScene';
import type { SkyPhase } from '../sky';
import { together } from '../../net/together';
import type { Seat } from '../../net/firebase';
import { PERSON } from '../../logic/people';
import { LIBRARY_ROOM } from '../art/generate';
import { placeFurniture, ON_WALL, RUG, type Piece } from '../world/furniture';

const W = LIBRARY_ROOM.cols * TILE;
const H = LIBRARY_ROOM.rows * TILE;
/** Two desks side by side: seat one on the left, seat two on the right. */
const DESKS: Record<Seat, { x: number; pip: number }> = {
  one: { x: 7 * TILE, pip: -18 },
  two: { x: 10 * TILE, pip: 18 },
};
const DESK_Y = 4 * TILE + 10;
const CHAIR_Y = 5 * TILE + 10;
const DOOR = { x: LIBRARY_ROOM.door, y: LIBRARY_ROOM.rows - 1 };
/** Below the bookcases: where the journal and the books can be reached from. */
const SHELF_REACH = 4 * TILE + 12;

const FURNITURE: Piece[] = [
  // Back wall: bookcases either side of the window, a map and a clock above them.
  { item: 'bookcases', x: 20, y: 20, block: [20, 48, 96, 6] },
  { item: 'bookcases2', x: 156, y: 20, block: [156, 48, 96, 6] },
  { item: 'worldMap', x: 52, y: 1, depth: ON_WALL },
  { item: 'clock', x: 196, y: 2, depth: ON_WALL },
  // Rugs: under the desks, and a runner from the door.
  { item: 'rugGold', x: 106, y: 64, depth: RUG },
  { item: 'rugRunner', x: 116, y: 116, depth: RUG },
  // Reading nooks in the front corners.
  { item: 'armchair', x: 20, y: 110, block: [21, 126, 30, 16] },
  { item: 'floorLamp', x: 54, y: 106, block: [55, 142, 14, 9] },
  { item: 'palm', x: 18, y: 144, block: [19, 164, 21, 11] },
  { item: 'armchair', x: 222, y: 110, block: [223, 126, 30, 16] },
  { item: 'globe', x: 206, y: 124, block: [206, 137, 13, 8] },
  { item: 'bushPlant', x: 236, y: 144, block: [237, 164, 16, 11] },
  { item: 'plantTall', x: 18, y: 54, block: [19, 76, 14, 9] },
  { item: 'plantRound', x: 238, y: 54, block: [239, 76, 14, 9] },
];
const pick = (lines: string[]) => () => bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);

export class LibraryScene extends WorldScene {
  private window!: Phaser.GameObjects.Image;
  private chairBacks = {} as Record<Seat, Phaser.GameObjects.Image>;
  private moteTimer = 0;
  private leaving = false;

  /** My desk. Without signing in you are seat one. */
  private mySeat(): Seat {
    return together.getState().seat ?? 'one';
  }

  private chair() {
    const d = DESKS[this.mySeat()];
    return { x: d.x, y: CHAIR_Y, pip: d.pip };
  }

  constructor() {
    super('Library');
  }

  protected fixedCamera() {
    return true;
  }

  protected indoorTint() {
    return this.phase === 'night' ? 0xc9b8d8 : 0xffeccc;
  }

  create() {
    this.leaving = false;
    this.add.image(0, 0, 'library-room').setOrigin(0).setDepth(-10);
    const [wx, wy] = LIBRARY_ROOM.windows[0];
    this.window = this.add.image(wx + 2, wy + 2, 'window', 0).setOrigin(0).setDepth(-9);
    for (const seat of ['one', 'two'] as Seat[]) {
      const x = DESKS[seat].x;
      this.add.image(x, DESK_Y, 'desk').setOrigin(0.5, 1).setDepth(DESK_Y).setFlipX(seat === 'two');
      this.add.image(x, 5 * TILE + 2, 'chair').setOrigin(0.5, 0).setDepth(-1);
      this.chairBacks[seat] = this.add.image(x, 5 * TILE + 8, 'chairBack').setOrigin(0.5, 0).setDepth(CHAIR_Y + 2).setVisible(false);
    }

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    placeFurniture(this, FURNITURE, block);
    block(0, 0, W, LIBRARY_ROOM.wallRows * TILE); // back wall
    block(0, 0, TILE, H); // left wall
    block(W - TILE, 0, TILE, H); // right wall
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE); // front wall, left of door
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE); // front wall, right of door
    block(DESKS.one.x - 24, DESK_Y - 12, DESKS.two.x - DESKS.one.x + 48, 12); // the two desks
    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    this.addLight(DESKS.one.x + 15, DESK_Y - 18, 64, 0.45);
    this.addLight(DESKS.two.x - 15, DESK_Y - 18, 64, 0.45);
    this.addLight(wx + 12, wy + 9, 50, 0.25);
    this.addLight(62, 112, 44, 0.45); // floor lamp

    this.interactables = [
      { x: this.chair().x, y: 5 * TILE + 6, r: 22, label: 'Study at your desk', act: () => bus.emit('open-study') },
      { x: 0, y: SHELF_REACH - 6, r: 26, label: 'Read your study journal', act: () => bus.emit('open-journal'), when: () => this.player.y < SHELF_REACH && this.player.x < 118 },
      { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway },
      {
        x: 0,
        y: SHELF_REACH - 6,
        r: 26,
        label: 'Browse the books',
        act: pick(['Poetry, star charts and a very old cookbook.', 'A book falls open at a pressed flower.', 'Every book here was read by someone who loved it.']),
        when: () => this.player.y < SHELF_REACH && this.player.x > 154,
      },
      ...this.seatsFor(FURNITURE),
      { x: 220, y: 150, r: 20, label: 'Spin the globe', act: pick(['The globe spins and stops on somewhere you want to visit together.', 'Round and round. Where next?']) },
    ];

    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (!!s.active !== !!prev.active) this.syncFocus(true);
      }),
    );
    this.syncFocus(false);
    bus.emit('scene', 'library');
  }

  private syncFocus(animate: boolean) {
    const a = gameStore.getState().active;
    // Starting a session while in an armchair: get up first, then sit at the desk.
    if (a) this.leaveSeat();
    const chair = this.chair();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (a) {
      this.sitting = true;
      body.setVelocity(0, 0);
      body.enable = false;
      this.player.setPosition(chair.x, chair.y).stop().setFrame(PERSON.sit);
      this.dir = 'up';
      this.pipAway = a.power === 'explore';
      this.pip.setPosition(chair.x + chair.pip, chair.y + 2).setFlipX(chair.pip > 0);
      this.chairBacks[this.mySeat()].setVisible(true);
      if (animate && this.pipAway) bus.emit('toast', 'Pip sets off into the mist while you focus.');
    } else {
      const wasSitting = this.sitting;
      this.sitting = false;
      body.enable = true;
      this.chairBacks[this.mySeat()].setVisible(false);
      if (wasSitting) {
        this.player.setPosition(chair.x, 6 * TILE + 10);
        this.dir = 'down';
        this.pipAway = false;
        this.pip.setPosition(chair.x + chair.pip, 6 * TILE + 10);
        this.resetTrail();
        if (animate) {
          this.hearts(this.player.x, this.player.y - 22, 0xffd36e, 6);
          this.hearts(this.pip.x, this.pip.y - 14, 0xff6b8a, 3);
        }
      }
    }
    this.refitCamera(W, H);
  }

  protected onSky(phase: SkyPhase) {
    this.window?.setFrame(phase === 'day' ? 0 : phase === 'dusk' ? 1 : 2);
  }

  protected assistDoor(vx: number, vy: number, dt: number) {
    const cx = DOOR.x * TILE + 8;
    const row = Math.floor((this.player.y - 1) / TILE);
    if (vy > 0 && Math.abs(vx) < 0.6 && row === DOOR.y - 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
  }

  protected tick(dt: number) {
    const pet = this.interactables[2];
    pet.x = this.pip.x;
    pet.y = this.pip.y;
    this.interactables[1].x = this.player.x;
    this.interactables[3].x = this.player.x;

    // The partner's chair back covers their legs while they sit at their desk.
    const partnerSeat: Seat = this.mySeat() === 'one' ? 'two' : 'one';
    const pose = together.getState().partner?.online ? together.getState().partner?.pose : null;
    this.chairBacks[partnerSeat].setVisible(!!pose?.sitting && pose.scene === 'library');

    if (!this.sitting && !this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y) {
      this.leaving = true;
      this.cameras.main.fadeOut(220, 23, 56, 71);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Island', { from: 'library' }));
    }

    const a = gameStore.getState().active;
    if (a && a.pausedAt === null) {
      this.moteTimer -= dt;
      if (this.moteTimer < 0) {
        this.moteTimer = 0.18;
        const subj = subjectById(gameStore.getState().subjects, a.subjectId);
        const tint = Phaser.Display.Color.HexStringToColor(subj?.color ?? '#ffd36e').color;
        this.sparkle(this.chair().x - 6 + Math.random() * 12, DESK_Y - 16, tint, 18);
      }
    }
  }
}
