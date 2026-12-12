import Phaser from 'phaser';
import { TILE, TIME_SCALE } from '../../config';
import { bus } from '../events';
import { setStudyPlace } from '../studyPlace';
import { gameStore, subjectById } from '../../store/store';
import { WorldScene, type Interactable } from './WorldScene';
import type { SkyPhase } from '../sky';
import { together } from '../../net/together';
import { seatAnim } from '../art/people';
import { activeMinutes } from '../../logic/time';
import { LIBRARY_ROOM, TOWN_LIBRARY_ROOM, type RoomSpec } from '../art/generate';
import { placeFurniture, ON_WALL, RUG, type Piece } from '../world/furniture';
import { chairY, standY, TOWN_DESKS, TOWN_LIBRARY_FURNITURE, type Desk } from '../world/townLibrary';
import { townsEnabled } from '../../net/town';
import { live, setDesk, startTable, tableRunning } from '../../net/townLive';
import { someoneSittingAt } from '../../net/peers';
import { OUTDOORS } from './outdoors';

/** The island library: two desks side by side, seat one on the left, seat two on the right. */
const ISLAND_DESKS: Desk[] = [
  { x: 7 * TILE, deskY: 5 * TILE + 10, flip: false, pip: -18, table: 'us' },
  { x: 10 * TILE, deskY: 5 * TILE + 10, flip: true, pip: 18, table: 'us' },
];
const ISLAND_FURNITURE: Piece[] = [
  // Back wall: bookcases either side of the window, a map and a clock above them.
  { item: 'bookcases', x: 20, y: 20, block: [20, 48, 96, 6] },
  { item: 'bookcases2', x: 156, y: 20, block: [156, 48, 96, 6] },
  { item: 'worldMap', x: 52, y: 1, depth: ON_WALL },
  { item: 'clock', x: 196, y: 2, depth: ON_WALL },
  // Rugs: under the desks, and a runner from the door.
  { item: 'rugGold', x: 106, y: 80, depth: RUG },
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

/** The island library or, in a town, the town library with its shared tables. */
const L: { room: RoomSpec; key: string; desks: Desk[]; furniture: Piece[]; booksFrom: number } = townsEnabled
  ? { room: TOWN_LIBRARY_ROOM, key: 'town-library-room', desks: TOWN_DESKS, furniture: TOWN_LIBRARY_FURNITURE, booksFrom: 250 }
  : { room: LIBRARY_ROOM, key: 'library-room', desks: ISLAND_DESKS, furniture: ISLAND_FURNITURE, booksFrom: 154 };
const W = L.room.cols * TILE;
const H = L.room.rows * TILE;
const DOOR = { x: L.room.door, y: L.room.rows - 1 };
/** Below the bookcases: where the journal and the books can be reached from. */
const SHELF_REACH = 4 * TILE + 12;
const pick = (lines: string[]) => () => bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);

export class LibraryScene extends WorldScene {
  private window!: Phaser.GameObjects.Image;
  private moteTimer = 0;
  private leaving = false;
  private petIt!: Interactable;
  private journalIt!: Interactable;
  private booksIt!: Interactable;

  /** My desk: on the island by my seat (seat one without signing in); in a town, the one I chose or a free one. */
  private myDesk(): number {
    if (!townsEnabled) return together.getState().seat === 'two' ? 1 : 0;
    return live.getState().desk ?? 0;
  }

  private chair() {
    const d = L.desks[this.myDesk()];
    return { x: d.x, y: chairY(d), pip: d.pip };
  }

  /** Someone else sits at this desk. */
  private taken(i: number): boolean {
    const d = L.desks[i];
    return someoneSittingAt('library', d.x, chairY(d), 8, 6);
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
    this.add.image(0, 0, L.key).setOrigin(0).setDepth(-10);
    const [wx, wy] = L.room.windows[0];
    this.window = this.add.image(wx + 2, wy + 2, 'window', 0).setOrigin(0).setDepth(-9);
    for (const d of L.desks) {
      this.add.image(d.x, d.deskY, townsEnabled ? 'desk-red' : 'desk').setOrigin(0.5, 1).setDepth(d.deskY).setFlipX(d.flip);
      // The chair behind the desk: its back shows over the desk top, behind whoever sits there.
      this.add.image(d.x, d.deskY - 30, townsEnabled ? 'chairBackRed' : 'chairBack').setOrigin(0.5, 0).setDepth(chairY(d) - 1);
    }

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    placeFurniture(this, L.furniture, block);
    block(0, 0, W, L.room.wallRows * TILE); // back wall
    block(0, 0, TILE, H); // left wall
    block(W - TILE, 0, TILE, H); // right wall
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE); // front wall, left of door
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE); // front wall, right of door
    for (const d of L.desks) block(d.x - 24, d.deskY - 12, 48, 12);
    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    for (const d of L.desks) this.addLight(d.x + (d.flip ? -15 : 15), d.deskY - 18, 64, 0.45);
    this.addLight(wx + 12, wy + 9, 50, 0.25);
    if (!townsEnabled) this.addLight(62, 112, 44, 0.45); // floor lamp
    else this.addLight(80, 178, 44, 0.45); // the reading lamp

    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.journalIt = { x: 0, y: SHELF_REACH - 6, r: 26, label: 'Read your study journal', act: () => bus.emit('open-journal'), when: () => this.player.y < SHELF_REACH && this.player.x < 118 };
    this.booksIt = {
      x: 0,
      y: SHELF_REACH - 6,
      r: 26,
      label: 'Browse the books',
      act: pick(['Poetry, star charts and a very old cookbook.', 'A book falls open at a pressed flower.', 'Every book here was read by someone who loved it.']),
      when: () => this.player.y < SHELF_REACH && this.player.x > L.booksFrom,
    };
    this.interactables = [
      ...(townsEnabled
        ? L.desks.map((d, i) => this.deskIt(d, i))
        : [{ x: this.chair().x, y: standY(L.desks[this.myDesk()]) - 2, r: 22, label: 'Study at your desk', act: () => bus.emit('open-study') }]),
      this.journalIt,
      this.petIt,
      this.booksIt,
      ...this.seatsFor(L.furniture),
      ...(townsEnabled ? [] : [{ x: 220, y: 150, r: 20, label: 'Spin the globe', act: pick(['The globe spins and stops on somewhere you want to visit together.', 'Round and round. Where next?']) }]),
      ...(townsEnabled
        ? [
            { x: 312, y: 200, r: 18, label: 'Spin the globe', act: pick(['The globe spins and stops somewhere new.', 'Round and round. Where next?']) },
          ]
        : []),
    ];

    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (!!s.active !== !!prev.active) this.syncFocus(true);
      }),
    );
    this.syncFocus(false);
    bus.emit('scene', 'library');
  }

  /** A desk in the town library: sit down to study, or join the table's timer if one is running. */
  private deskIt(d: Desk, i: number): Interactable {
    return {
      x: d.x,
      y: standY(d) - 2,
      r: 16,
      get label() {
        const t = live.getState().tables[d.table];
        if (tableRunning(t)) return `Join the table (${Math.max(1, Math.ceil((t.endsAt - Date.now()) / 60000))} min left)`;
        return 'Sit at this study table (shared timer)';
      },
      act: () => {
        setDesk(i);
        bus.emit('open-study');
      },
      when: () => !gameStore.getState().active && !this.taken(i),
    };
  }

  private syncFocus(animate: boolean) {
    const a = gameStore.getState().active;
    // Starting a session while in an armchair: get up first, then sit at the desk.
    if (a) {
      this.leaveSeat();
      setStudyPlace({ scene: 'Library', x: 0, y: 0 });
    }
    if (a && townsEnabled) {
      // My chosen desk, or the first free one if someone sat down there meanwhile.
      const want = live.getState().desk;
      const desk = want !== null && !this.taken(want) ? want : L.desks.findIndex((_, i) => !this.taken(i));
      setDesk(desk < 0 ? 0 : desk);
      // The first person at a table starts its shared timer; everyone after can join it.
      const left = (a.plannedMin - activeMinutes(a, Date.now(), TIME_SCALE)) * (60000 / TIME_SCALE);
      startTable(L.desks[this.myDesk()].table, Date.now() + left);
    }
    const chair = this.chair();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (a) {
      this.sitting = true;
      body.setVelocity(0, 0);
      body.enable = false;
      // Behind the desk, facing the room.
      this.seatPose = 'front';
      this.player.setPosition(chair.x, chair.y).play(seatAnim(this.myKey, 'front'));
      this.dir = 'down';
      this.pipAway = a.power === 'explore';
      const deskY = L.desks[this.myDesk()].deskY;
      this.pip.setPosition(chair.x + (chair.pip < 0 ? -34 : 34), deskY + 4).setFlipX(chair.pip > 0);
      if (animate && this.pipAway) bus.emit('toast', 'Pip sets off into the mist while you focus.');
    } else {
      const wasSitting = this.sitting;
      this.sitting = false;
      body.enable = true;
      if (wasSitting) {
        this.player.setPosition(chair.x, standY(L.desks[this.myDesk()]));
        this.dir = 'down';
        this.pipAway = false;
        this.pip.setPosition(chair.x + (chair.pip < 0 ? -20 : 20), standY(L.desks[this.myDesk()]));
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
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    this.journalIt.x = this.player.x;
    this.booksIt.x = this.player.x;

    if (!this.sitting && !this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y) {
      this.leaving = true;
      this.cameras.main.fadeOut(220, 42, 26, 16);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(OUTDOORS, { from: 'library' }));
    }

    const a = gameStore.getState().active;
    if (a && a.pausedAt === null) {
      this.moteTimer -= dt;
      if (this.moteTimer < 0) {
        this.moteTimer = 0.18;
        const subj = subjectById(gameStore.getState().subjects, a.subjectId);
        const tint = Phaser.Display.Color.HexStringToColor(subj?.color ?? '#ffd36e').color;
        this.sparkle(this.chair().x - 6 + Math.random() * 12, L.desks[this.myDesk()].deskY - 16, tint, 18);
      }
    }
  }
}
