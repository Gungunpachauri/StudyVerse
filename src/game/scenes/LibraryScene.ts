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
import { chairY, deskName, FRONT_DESK, LONG_RUG, sharedTable, STACKS, standY, TABLE_TAGS, TOWN_DESKS, TOWN_LAMPS, TOWN_LIBRARY_FURNITURE, TOWN_TABLE_ART, type Desk } from '../world/townLibrary';
import { ensurePerson, personAnim, PERSON_SCALE } from '../art/people';
import type { Peer } from '../../net/peers';
import { townsEnabled } from '../../net/town';
import { live, setDesk, startTable, tableRunning } from '../../net/townLive';
import { peers, someoneSittingAt } from '../../net/peers';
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
  ? { room: TOWN_LIBRARY_ROOM, key: 'town-library-room', desks: TOWN_DESKS, furniture: TOWN_LIBRARY_FURNITURE, booksFrom: 396 }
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
  private heartTimer = 3;
  private markerTimer = 0;
  private markers: Phaser.GameObjects.Arc[] = [];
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
    if (townsEnabled) this.add.image(LONG_RUG.x, LONG_RUG.y, 'rug-long').setOrigin(0).setDepth(RUG); // under the long table
    if (!townsEnabled) {
      for (const d of L.desks) {
        this.add.image(d.x, d.deskY, 'desk').setOrigin(0.5, 1).setDepth(d.deskY).setFlipX(d.flip);
        // The chair behind the desk: its back shows over the desk top, behind whoever sits there.
        this.add.image(d.x, d.deskY - 30, 'chairBack').setOrigin(0.5, 0).setDepth(chairY(d) - 1);
      }
    }

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    placeFurniture(this, L.furniture, block);
    if (townsEnabled) placeFurniture(this, TOWN_TABLE_ART, block); // tables, their chairs and lamps
    block(0, 0, W, L.room.wallRows * TILE); // back wall
    block(0, 0, TILE, H); // left wall
    block(W - TILE, 0, TILE, H); // right wall
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE); // front wall, left of door
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE); // front wall, right of door
    if (!townsEnabled) for (const d of L.desks) block(d.x - 24, d.deskY - 12, 48, 12);
    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    if (townsEnabled) {
      for (const [x, y] of TOWN_LAMPS) this.addLight(x, y, 52, 0.5);
    } else for (const d of L.desks) this.addLight(d.x + (d.flip ? -15 : 15), d.deskY - 18, 64, 0.45);
    this.addLight(wx + 12, wy + 9, 50, 0.25);
    if (!townsEnabled) this.addLight(62, 112, 44, 0.45); // floor lamp
    else {
      this.addLight(424, 100, 44, 0.45); // the reading lamp
      this.addLight(368, 36, 60, 0.55); // the fireplace
    }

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
      this.booksIt,
      ...this.seatsFor(L.furniture),
      ...(townsEnabled ? [] : [{ x: 220, y: 150, r: 20, label: 'Spin the globe', act: pick(['The globe spins and stops on somewhere you want to visit together.', 'Round and round. Where next?']) }]),
      ...(townsEnabled
        ? [
            { x: 446, y: 128, r: 18, label: 'Spin the globe', act: pick(['The globe spins and stops somewhere new.', 'Round and round. Where next?']) },
          ]
        : []),
    ];

    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (!!s.active !== !!prev.active) this.syncFocus(true);
      }),
    );
    if (townsEnabled) this.setupTownLibrary();
    this.syncFocus(false);
    bus.emit('scene', 'library');

    if (townsEnabled) {
      // A small light over every seat: green when free, gold when someone is studying there.
      this.markers = L.desks.map((d) => this.add.circle(d.x, chairY(d) - 34, 2.5, 0x7fd18b).setStrokeStyle(1, 0x2b1d14).setDepth(9000));
      this.markerTimer = 0;
      // Walking in: who is here and how many seats are free.
      this.time.delayedCall(900, () => {
        if (!this.scene.isActive()) return;
        const here = peers.getState().list.filter((p) => p.pose?.scene === 'library');
        const free = L.desks.filter((_, i) => !this.taken(i)).length;
        const names = here.slice(0, 3).map((p) => p.name.split(' ')[0]);
        const who = here.length ? `${names.join(', ')}${here.length > 3 ? ` and ${here.length - 3} more` : ''} ${here.length === 1 ? 'is' : 'are'} here` : 'Nobody else is here yet';
        bus.emit('toast', `The library · ${who} · ${free} of ${L.desks.length} seats free`);
      });
    }
  }

  private tableTags = new Map<string, Phaser.GameObjects.Text>();
  private globe?: Phaser.GameObjects.Image;
  private globeTween?: Phaser.Tweens.Tween;
  private libTimer = 0;

  /** The town library's own things: the librarian, the stacks, the globe and one tag per shared table. */
  private setupTownLibrary() {
    // The librarian behind the front desk (the same kind of character as everyone else).
    const look = { base: 'adam', hair: 'grey', top: 'green' } as const;
    const sprite = this.add.sprite(FRONT_DESK.x + 32, FRONT_DESK.y + 10, '__DEFAULT').setOrigin(0.5, 1).setScale(PERSON_SCALE).setDepth(FRONT_DESK.y + 10);
    ensurePerson(this.game, look)
      .then((key) => sprite.active && sprite.setTexture(key, 0).play(personAnim(key, 'idle', 'down')))
      .catch(() => {});
    this.interactables.push(
      { x: FRONT_DESK.x + 32, y: FRONT_DESK.y + 34, r: 22, label: 'Talk to the librarian (your library card)', act: () => bus.emit('open-library-card') },
      { x: STACKS.x + STACKS.w / 2, y: STACKS.y + 42, r: 30, label: 'Browse the stacks (your study journal)', act: () => bus.emit('open-journal') },
    );
    this.globe = this.children.list.find((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image && o.frame.name === 'lzGlobe');
    this.globeTween = undefined;
    this.tableTags.clear();
    for (const [id, t] of Object.entries(TABLE_TAGS))
      this.tableTags.set(
        id,
        this.add
          .text(t.x, t.y, '', { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '6px', color: '#231520', backgroundColor: '#eae178' })
          .setPadding(2, 1, 2, 1)
          .setOrigin(0.5, 1)
          .setResolution(4)
          .setDepth(8500)
          .setVisible(false),
      );
  }

  /** The shared table a seated person (by their feet) is at, if any. */
  private tableAt(x: number, y: number): string | null {
    const d = L.desks.find((d) => sharedTable(d) && Math.abs(x - d.x) < 8 && Math.abs(y - chairY(d)) < 6);
    return d ? d.table : null;
  }

  /** At a shared table one tag shows the shared timer, so a peer's own tag drops its minutes. */
  protected peerTagStatus(p: Peer) {
    if (townsEnabled && p.pose?.sitting && p.pose.scene === 'library' && this.tableAt(p.pose.x, p.pose.y)) return { brk: p.pose.brk };
    return p.pose ?? {};
  }

  protected myTagStatus(st: { focus: number | null; brk: number | null }) {
    return townsEnabled && this.sitting && sharedTable(L.desks[this.myDesk()]) ? { brk: st.brk } : st;
  }

  /** The library whispers: chat reaches people at your table, or right beside you. */
  protected hears(p: Peer): boolean {
    if (!townsEnabled || !p.pose || p.pose.scene !== 'library') return true;
    const mine = this.sitting ? L.desks[this.myDesk()]?.table : null;
    const theirs = p.pose.sitting ? this.tableAt(p.pose.x, p.pose.y) : null;
    if (mine && theirs) return mine === theirs;
    return Math.hypot(p.pose.x - this.player.x, p.pose.y - this.player.y) < 40;
  }

  /** Twice a second: the table tags, and the globe, which turns while anyone in the room studies. */
  private libraryTick(dt: number) {
    this.libTimer -= dt;
    if (this.libTimer > 0 || !townsEnabled) return;
    this.libTimer = 0.5;
    const now = Date.now();
    const list = peers.getState().list.filter((p) => p.pose?.sitting && p.pose.scene === 'library');
    const a = gameStore.getState().active;
    let anyone = !!a || list.some((p) => (p.pose!.focus ?? 0) > now);
    for (const [id, tag] of this.tableTags) {
      const t = live.getState().tables[id];
      const seated = list.filter((p) => this.tableAt(p.pose!.x, p.pose!.y) === id && (p.pose!.focus ?? 0) > now);
      const meHere = !!a && this.sitting && L.desks[this.myDesk()]?.table === id;
      const on = tableRunning(t) && (seated.length > 0 || meHere);
      if (seated.length) anyone = true;
      tag.setVisible(on);
      if (on) tag.setText(`${TABLE_TAGS[id].name} ${Math.max(1, Math.ceil((t!.endsAt - now) / 60000))}m`);
    }
    if (this.globe && anyone && !this.globeTween) this.globeTween = this.tweens.add({ targets: this.globe, scaleX: 0.85, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    if (this.globe && !anyone && this.globeTween) {
      this.globeTween.stop();
      this.globeTween = undefined;
      this.globe.setScale(1);
    }
  }

  /** A desk in the town library: sit down to study, or join the table's timer if one is running. */
  private deskIt(d: Desk, i: number): Interactable {
    return {
      x: d.x,
      y: standY(d) - 2,
      r: 16,
      get label() {
        const t = live.getState().tables[d.table];
        if (d.kind === 'quiet') return 'Sit at a quiet desk (just you)';
        if (tableRunning(t)) return `Join the ${d.kind === 'long' ? 'long table' : 'table'} (${Math.max(1, Math.ceil((t.endsAt - Date.now()) / 60000))} min left)`;
        return d.kind === 'long' ? 'Sit at the long table (study as a group)' : 'Sit at a table for two (shared timer)';
      },
      act: () => {
        setDesk(i);
        bus.emit('open-study');
      },
      when: () => !gameStore.getState().active && !this.taken(i),
    };
  }

  /** Where the others studying at my (shared) table sit. */
  private tableMates(): { x: number; y: number }[] {
    const mine = L.desks[this.myDesk()];
    if (!this.sitting || !sharedTable(mine)) return [];
    return peers
      .getState()
      .list.filter((p) => p.pose?.sitting && p.pose.scene === 'library')
      .filter((p) => L.desks.some((d) => d !== mine && d.table === mine.table && Math.abs(p.pose!.x - d.x) < 8 && Math.abs(p.pose!.y - chairY(d)) < 6))
      .map((p) => ({ x: p.pose!.x, y: p.pose!.y }));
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
      const mine = L.desks[this.myDesk()];
      if (sharedTable(mine)) startTable(mine.table, Date.now() + left);
      gameStore.getState().tagActive({ place: 'library', seat: deskName(mine) });
    }
    const chair = this.chair();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (a) {
      this.sitting = true;
      body.setVelocity(0, 0);
      body.enable = false;
      // Behind the desk facing the room, back to the room, or sideways at the end of a table for two.
      const pose = L.desks[this.myDesk()].pose ?? 'front';
      this.seatPose = pose;
      this.player.setPosition(chair.x, chair.y).play(seatAnim(this.myKey, pose));
      this.dir = pose === 'desk' ? 'up' : pose === 'chairR' ? 'right' : pose === 'chairL' ? 'left' : 'down';
      this.pipAway = a.power === 'explore';
      const deskY = L.desks[this.myDesk()].deskY;
      const pipY = pose === 'front' ? deskY + 4 : chair.y + 8;
      const pipDx = pose === 'front' ? 34 : 22;
      this.pip.setPosition(chair.x + (chair.pip < 0 ? -pipDx : pipDx), pipY).setFlipX(chair.pip > 0);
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
    this.libraryTick(dt);
    this.markerTimer -= dt;
    if (this.markers.length && this.markerTimer < 0) {
      this.markerTimer = 0.5;
      L.desks.forEach((_, i) => {
        const m = this.markers[i];
        const busy = this.taken(i);
        m.setFillStyle(busy ? 0xffd36e : 0x7fd18b).setVisible(!this.sitting || busy);
      });
    }
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    this.journalIt.x = this.player.x;
    this.booksIt.x = this.player.x;

    if (!this.sitting && !this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y && Math.abs(this.player.x - (DOOR.x * TILE + 8)) < 10) {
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
      // Together hearts: while someone else is studying at my table too, hearts float over each of us now and then.
      this.heartTimer -= dt;
      if (this.heartTimer < 0) {
        this.heartTimer = 6 + Math.random() * 4;
        const mates = this.tableMates();
        if (mates.length) {
          this.hearts(this.player.x, this.player.y - 26, 0xff6b8a, 3);
          for (const m of mates) this.hearts(m.x, m.y - 26, 0xff6b8a, 3);
        }
      }
    }
  }
}
