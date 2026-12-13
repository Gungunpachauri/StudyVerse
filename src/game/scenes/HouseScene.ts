import Phaser from 'phaser';
import { TILE } from '../../config';
import { studyPlace } from '../studyPlace';
import { bus, type DecorState } from '../events';
import { gameStore } from '../../store/store';
import { WorldScene, type Interactable } from './WorldScene';
import type { SeatPose } from '../../logic/people';
import type { SkyPhase } from '../sky';
import { HOUSE_ROOM, roomItemSize } from '../art/generate';
import { canPlace, CATALOGUE, SHOW_HOME, footprint, snap, type HomeItem, type PlaceArea, type Rect } from '../../logic/home';
import { placeFurniture, RUG, ON_WALL as WALL, seatCover, type Piece } from '../world/furniture';
import { OUTDOORS } from './outdoors';
import { myHousehold, town, townsEnabled } from '../../net/town';
import { live, watchVisitHome } from '../../net/townLive';

const { cols, rows, windows } = HOUSE_ROOM;
const W = cols * TILE;
const H = rows * TILE;
const DOOR = { x: HOUSE_ROOM.door, y: rows - 1 };
const WALL_H = HOUSE_ROOM.wallRows * TILE;
/** Where bought furniture may go: the floor inside the outer walls, and the back wall for pictures. */
const AREA: PlaceArea = {
  floor: { x: TILE, y: WALL_H, w: W - 2 * TILE, h: (rows - 1) * TILE - WALL_H },
  wall: { x: TILE, y: 4, w: W - 2 * TILE, h: WALL_H - 10 },
};
/** Keep the way in and out free. */
const DOORWAY: Rect = { x: DOOR.x * TILE - 4, y: (DOOR.y - 1) * TILE, w: TILE + 8, h: 2 * TILE };

const FURNITURE: Piece[] = [
  // Bedroom
  { item: 'wardrobe', x: 16, y: 10, block: [16, 64, 48, 10] },
  { item: 'nightstand', x: 64, y: 52, block: [64, 64, 16, 8] },
  { item: 'bedLamp', x: 66, y: 38, depth: 73 },
  { item: 'bed', x: 80, y: 50, block: [80, 64, 48, 40] },
  { item: 'nightstandSmall', x: 128, y: 52, block: [128, 64, 14, 8] },
  { item: 'bedLamp', x: 129, y: 38, depth: 73 },
  { item: 'painting', x: 84, y: 12, depth: WALL },
  { item: 'rugBlue', x: 46, y: 106, depth: RUG },
  { item: 'plant', x: 124, y: 118, block: [124, 140, 15, 8] },
  // The study desk in the corner: a lamp and notebooks on it, and its chair (seen from behind) drawn over whoever sits.
  { item: 'studyDesk', x: 22, y: 160, block: [22, 166, 32, 15] },
  { item: 'lzLamp', x: 24, y: 152, depth: 181.5 },
  { item: 'notebooks', x: 40, y: 165, depth: 181.6 },
  { item: 'lzChairBack', x: 32, y: 169, depth: 190 },
  { item: 'bookcase', x: 80, y: 168, block: [80, 192, 32, 10] },
  // Living room
  { item: 'bookcaseB', x: 154, y: 32, block: [154, 56, 32, 10] },
  { item: 'fireplace', x: 192, y: 26, block: [192, 64, 32, 10] },
  { item: 'bookcaseC', x: 230, y: 32, block: [230, 56, 32, 10] },
  { item: 'floorLamp', x: 150, y: 150, block: [150, 186, 16, 10] },
  { item: 'plantRound', x: 252, y: 165, block: [252, 186, 14, 10] },
  { item: 'rugRed', x: 176, y: 90, depth: RUG },
  { item: 'sofaL', x: 147, y: 80, block: [147, 96, 31, 30] },
  { item: 'sofaR', x: 238, y: 80, block: [238, 96, 31, 30] },
  { item: 'coffeeTable', x: 192, y: 100, block: [194, 106, 28, 9] },
  { item: 'rugRound', x: 176, y: 177, depth: RUG },
  // Kitchen
  { item: 'clock', x: 279, y: 1, depth: WALL },
  { item: 'cupboards', x: 298, y: 5, depth: WALL },
  { item: 'fridge', x: 274, y: 18, block: [272, 64, 124, 10] },
  { item: 'drawers', x: 298, y: 32 },
  { item: 'stove', x: 330, y: 32 },
  { item: 'drawers', x: 362, y: 32 },
  { item: 'sink', x: 362, y: 33, depth: 75 },
  { item: 'chairDown', x: 328, y: 122 },
  { item: 'table', x: 312, y: 136, block: [312, 146, 48, 20] },
  { item: 'chairRight', x: 296, y: 140, block: [297, 160, 14, 10] },
  { item: 'chairLeft', x: 360, y: 140, block: [361, 160, 14, 10] },
  { item: 'plantTall', x: 380, y: 176, block: [381, 198, 14, 8] },
];

const pick = (lines: string[]) => () => bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);

/** Our house: a bedroom, a living room with a fireplace, and a kitchen. A place to hang out between sessions. */
/** `visit` while in the town's show home (not a real household). */
const SHOW_VISIT = 'show-home';

export class HouseScene extends WorldScene {
  private glass: Phaser.GameObjects.Image[] = [];
  /** The house's own interactions (and seats), and Pip; seats on bought furniture are added to these. */
  private fixedIts: Interactable[] = [];
  private petIt!: Interactable;
  private zzzTimer = 0;
  private emberTimer = 0;
  private leaving = false;
  /** Walls and the house's own furniture: bought pieces may not stand on these. */
  private fixedBlocks: Rect[] = [];
  /** Windows and everything already covering the back wall: pictures may not hang over these. */
  private wallBlocks: Rect[] = [];
  private homeSolids!: Phaser.Physics.Arcade.StaticGroup;
  private homeImages = new Map<string, Phaser.GameObjects.Image>();
  private homeCovers: Phaser.GameObjects.Image[] = [];
  private decor: DecorState['mode'] = 'off';
  /** The piece in hand while placing, and the mode to return to afterwards. */
  private holding: { id: string; ghost: Phaser.GameObjects.Image; back: 'off' | 'arrange' } | null = null;
  /** Towns: the household whose house I'm visiting (null: my own house). Visitors look and sit, never rearrange. */
  private visit: string | null = null;

  constructor() {
    super('House');
  }

  protected fixedCamera() {
    return true;
  }

  protected indoorTint() {
    return this.phase === 'night' ? 0xc9b8d8 : 0xffeccc;
  }

  create(data: { visit?: string; demo?: boolean } = {}) {
    this.visit = townsEnabled ? (data.demo ? SHOW_VISIT : (data.visit ?? null)) : null;
    this.leaving = false;
    this.glass = [];
    this.add.image(0, 0, 'house-room').setOrigin(0).setDepth(-10);
    for (const [x, y] of windows) this.glass.push(this.add.image(x + 2, y + 2, 'window', 0).setOrigin(0).setDepth(-9));

    const solids = this.physics.add.staticGroup();
    this.fixedBlocks = [DOORWAY];
    this.wallBlocks = windows.map(([x, y]) => ({ x: x - 2, y, w: 28, h: 21 }));
    this.homeImages = new Map();
    this.homeCovers = [];
    this.decor = 'off';
    this.holding = null;
    this.frozen = false;
    for (const f of FURNITURE) {
      const { w, h } = roomItemSize(f.item);
      if (f.depth !== RUG && f.y < WALL_H) this.wallBlocks.push({ x: f.x, y: f.y, w, h });
    }
    const block = (x: number, y: number, w: number, h: number) => {
      this.fixedBlocks.push({ x, y, w, h });
      solids.add(this.add.zone(x + w / 2, y + h / 2, w, h));
    };
    placeFurniture(this, FURNITURE, block);
    // The bed's duvet again, over anyone lying in it (it hides everything below their head).
    const bed = FURNITURE.find((f) => f.item === 'bed')!;
    this.add.image(bed.x, bed.y + 17, 'room-items', 'bedCover').setOrigin(0).setDepth(bed.y + 56 + 2);

    block(0, 0, W, HOUSE_ROOM.wallRows * TILE); // back wall
    block(0, 0, TILE, H); // left wall
    block((cols - 1) * TILE, 0, TILE, H); // right wall
    const part = HOUSE_ROOM.partition!;
    block(part.x - 3, 0, 6, part.end + 10); // bedroom wall
    block(0, DOOR.y * TILE, DOOR.x * TILE, TILE); // front wall, left of the door
    block((DOOR.x + 1) * TILE, DOOR.y * TILE, W, TILE); // front wall, right of the door

    this.setupWorld(W, H + TILE, DOOR.x * TILE + 8, (DOOR.y - 1) * TILE + 12, 'up');
    this.physics.world.setBounds(0, 0, W, H + TILE);
    this.physics.add.collider(this.player, solids);
    this.homeSolids = this.physics.add.staticGroup();
    this.physics.add.collider(this.player, this.homeSolids);
    this.renderHome();

    this.addLight(208, 58, 90, 0.6); // fireplace
    this.addLight(72, 42, 36, 0.45); // bedside lamps
    this.addLight(135, 42, 36, 0.45);
    this.addLight(184, 34, 44, 0.45); // floor lamp
    for (const [x, y] of windows) this.addLight(x + 12, y + 9, 40, 0.25);

    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.fixedIts = [
      { x: 40, y: 86, r: 22, label: 'Change your outfit', act: () => bus.emit('open-look') },
      { x: 208, y: 86, r: 22, label: 'Warm up by the fire', act: () => this.warmUp() },
      {
        x: 286,
        y: 86,
        r: 16,
        label: 'Peek in the fridge',
        act: pick(['Milk, eggs from the hens, and a slice of cake saved for later.', 'Cold juice and a jar of strawberry jam.', 'A note on the shelf: "Snack after studying!"']),
      },
      { x: 346, y: 86, r: 18, label: 'Check the stove', act: pick(['Something warm is simmering. It smells lovely.', 'The kettle is on. Tea after the next session?']) },
      { x: 336, y: 178, r: 24, label: 'Look at the table', act: pick(['Two mugs and a plate of biscuits.', 'A good spot to plan the week together.']) },
      ...(this.visit ? [] : [{ x: 208, y: 120, r: 18, label: 'Browse the furniture catalogue', act: () => bus.emit('open-shop') }]),
      ...this.seatsFor(FURNITURE),
    ];
    this.refreshInteractables();

    // Decorating: the shop and the decorating bar send these (not while visiting someone else's house).
    this.onCleanup(bus.on('place', (id) => !this.visit && this.pickUp(id, this.decor === 'arrange' ? 'arrange' : 'off')));
    this.onCleanup(bus.on('arrange', () => !this.visit && this.setDecor('arrange')));
    this.onCleanup(
      bus.on('decor-cmd', (cmd) => {
        if (this.visit) return;
        if (cmd === 'put') this.putDown();
        else if (cmd === 'away') this.putAway();
        else this.endDecor();
      }),
    );
    this.onCleanup(() => {
      this.holding = null;
      bus.emit('decor-state', { mode: 'off' });
    });
    this.input.on('pointermove', this.onDecorMove, this);
    this.input.on('pointerdown', this.onDecorTap, this);
    this.input.keyboard!.on('keydown', this.onDecorKey, this);
    this.onCleanup(() => {
      this.input.off('pointermove', this.onDecorMove, this);
      this.input.off('pointerdown', this.onDecorTap, this);
      this.input.keyboard?.off('keydown', this.onDecorKey, this);
    });

    // Starting a focus session: study right here, on the sofa or at the table (the nearest free seat).
    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (s.home !== prev.home && !this.visit) this.renderHome();
      }),
    );
    const place = studyPlace();
    this.studyAnywhere(place.scene === 'House' ? place : undefined);
    if (this.visit === SHOW_VISIT) {
      bus.emit('toast', "The town's show home: a house as it comes, with a few things from the catalogue. Walk out the door when you're done.");
    } else if (this.visit) {
      const hh = this.visit;
      watchVisitHome(hh);
      this.onCleanup(live.subscribe((st, prev) => st.visitHome !== prev.visitHome && this.renderHome()));
      this.onCleanup(() => watchVisitHome(null));
      const name = town.getState().households[hh]?.name ?? 'your neighbours';
      bus.emit('toast', `You're visiting ${name}. Make yourself at home: sit anywhere, and walk out the door when you're done.`);
    }
    this.refitCamera(W, H);
    bus.emit('scene', this.visit ? 'visit' : 'house');
  }

  /** Towns: inside a house is a place of its own, shared only with the household and its visitors. */
  protected placeName(): string {
    // The show home is nobody's: count me as out in the park while I look round.
    if (this.visit === SHOW_VISIT) return 'park';
    return `house-${this.visit ?? myHousehold()?.id ?? 'none'}`;
  }

  /** The furniture standing in this house: mine (my save), or the house I'm visiting. */
  private homeItems(): HomeItem[] {
    if (this.visit === SHOW_VISIT) return SHOW_HOME;
    return this.visit ? (live.getState().visitHome?.items ?? []) : gameStore.getState().home;
  }

  // ---------------- bought furniture ----------------

  private rectOf(h: Pick<HomeItem, 'item' | 'x' | 'y'>): Rect {
    const { w, h: ht } = roomItemSize(h.item);
    return { x: h.x, y: h.y, w, h: ht };
  }

  /** Draws every placed piece (except the one in hand) and makes the standing ones solid. */
  private renderHome() {
    this.homeImages.forEach((img) => img.destroy());
    this.homeImages.clear();
    this.homeCovers.forEach((c) => c.destroy());
    this.homeCovers = [];
    this.homeSolids.clear(true, true);
    for (const h of this.homeItems()) {
      if (!h.placed || h.id === this.holding?.id) continue;
      const kind = CATALOGUE[h.item].kind;
      const img = this.add.image(h.x, h.y, 'room-items', h.item).setOrigin(0);
      if (kind === 'floor') {
        const cover = seatCover(this, img);
        if (cover) this.homeCovers.push(cover);
      } else img.setDepth(kind === 'rug' ? RUG + 0.5 : WALL + 0.5);
      this.homeImages.set(h.id, img);
      const f = footprint(kind, this.rectOf(h));
      if (f) this.homeSolids.add(this.add.zone(f.x + f.w / 2, f.y + f.h / 2, f.w, f.h));
    }
    this.refreshInteractables();
  }

  /** Whether the piece in hand fits where it is now. */
  private fits(): boolean {
    const hold = this.holding;
    if (!hold) return false;
    const piece = gameStore.getState().home.find((h) => h.id === hold.id);
    if (!piece) return false;
    const kind = CATALOGUE[piece.item].kind;
    const r = this.rectOf({ item: piece.item, x: hold.ghost.x, y: hold.ghost.y });
    const others = gameStore.getState().home.filter((h) => h.placed && h.id !== hold.id);
    const blocked = [...this.fixedBlocks, { x: this.player.x - 5, y: this.player.y - 6, w: 10, h: 7 }];
    const wallBlocked = [...this.wallBlocks];
    for (const o of others) {
      const ok = CATALOGUE[o.item].kind;
      const f = footprint(ok, this.rectOf(o));
      if (f) blocked.push(f);
      if (ok === 'wall') wallBlocked.push(this.rectOf(o));
    }
    return canPlace(kind, r, AREA, blocked, wallBlocked);
  }

  private setDecor(mode: DecorState['mode']) {
    this.decor = mode;
    this.frozen = mode !== 'off';
    // Decorating needs the whole room in view; walking around fills the screen again.
    this.refitCamera(W, H);
    this.emitDecor();
  }

  private emitDecor() {
    const hold = this.holding;
    const piece = hold && gameStore.getState().home.find((h) => h.id === hold.id);
    const valid = hold ? this.fits() : undefined;
    hold?.ghost.setTint(valid ? 0xb8f0b0 : 0xff7777).setAlpha(valid ? 0.9 : 0.7);
    bus.emit('decor-state', { mode: this.decor, name: piece ? CATALOGUE[piece.item].name : undefined, valid });
  }

  /** Take a piece in hand: a bought one from storage, or one already standing in the house. */
  private pickUp(id: string, back: 'off' | 'arrange') {
    const piece = gameStore.getState().home.find((h) => h.id === id);
    if (!piece || this.holding) return;
    const { w, h } = roomItemSize(piece.item);
    const kind = CATALOGUE[piece.item].kind;
    const start = piece.placed
      ? { x: piece.x, y: piece.y }
      : kind === 'wall'
        ? { x: snap(this.player.x - w / 2), y: 12 }
        : { x: snap(this.player.x - w / 2), y: snap(this.player.y - h - 14) };
    const ghost = this.add.image(start.x, start.y, 'room-items', piece.item).setOrigin(0).setDepth(8500);
    this.holding = { id, ghost, back };
    this.renderHome();
    this.setDecor('placing');
  }

  private moveGhost(x: number, y: number) {
    const hold = this.holding;
    if (!hold) return;
    hold.ghost.setPosition(Phaser.Math.Clamp(snap(x), 0, W - hold.ghost.width), Phaser.Math.Clamp(snap(y), 0, H - hold.ghost.height));
    this.emitDecor();
  }

  /** Follow the pointer: standing pieces by their base, pictures and rugs by their middle. */
  private ghostAt(px: number, py: number) {
    const hold = this.holding;
    if (!hold) return;
    const piece = gameStore.getState().home.find((h) => h.id === hold.id);
    const standing = piece && CATALOGUE[piece.item].kind === 'floor';
    this.moveGhost(px - hold.ghost.width / 2, standing ? py - hold.ghost.height + 6 : py - hold.ghost.height / 2);
  }

  private putDown() {
    const hold = this.holding;
    if (!hold) return;
    if (!this.fits()) {
      bus.emit('toast', 'It does not fit there. Try somewhere else.');
      return;
    }
    const { x, y } = hold.ghost;
    hold.ghost.destroy();
    this.holding = null;
    gameStore.getState().placeItem(hold.id, x, y);
    this.hearts(x + 8, y, 0xffd36e, 3);
    this.setDecor(hold.back);
  }

  private putAway() {
    const hold = this.holding;
    if (!hold) return;
    hold.ghost.destroy();
    this.holding = null;
    gameStore.getState().putAway(hold.id);
    this.renderHome();
    bus.emit('toast', 'Put away. It waits in the catalogue under "Our things".');
    this.setDecor(hold.back);
  }

  private endDecor() {
    if (this.holding) this.putAway();
    this.setDecor('off');
  }

  private onDecorMove(p: Phaser.Input.Pointer) {
    if (this.holding && p.wasTouch === false) this.ghostAt(p.worldX, p.worldY);
  }

  private onDecorTap(p: Phaser.Input.Pointer) {
    if (this.decor === 'off') return;
    if (this.holding) {
      // A tap moves the piece there; a second tap on the same spot (or a click) puts it down.
      const before = { x: this.holding.ghost.x, y: this.holding.ghost.y };
      this.ghostAt(p.worldX, p.worldY);
      if (!p.wasTouch || (before.x === this.holding.ghost.x && before.y === this.holding.ghost.y)) this.putDown();
      return;
    }
    // Arranging: pick up the bought piece under the pointer, the front-most first.
    const hit = [...this.homeImages.entries()]
      .filter(([, img]) => img.getBounds().contains(p.worldX, p.worldY))
      .sort((a, b) => b[1].depth - a[1].depth)[0];
    if (hit) this.pickUp(hit[0], 'arrange');
  }

  private onDecorKey(e: KeyboardEvent) {
    if (this.decor === 'off') return;
    const hold = this.holding;
    const k = e.key.toLowerCase();
    if (hold) {
      const step: Record<string, [number, number]> = { arrowleft: [-4, 0], a: [-4, 0], arrowright: [4, 0], d: [4, 0], arrowup: [0, -4], w: [0, -4], arrowdown: [0, 4], s: [0, 4] };
      if (step[k]) this.moveGhost(hold.ghost.x + step[k][0], hold.ghost.y + step[k][1]);
      else if (k === 'e' || k === 'enter' || k === ' ') this.putDown();
      else if (k === 'escape' || k === 'x' || k === 'delete' || k === 'backspace') this.putAway();
    } else if (k === 'escape') this.endDecor();
  }

  protected atHome(): boolean {
    return !this.visit;
  }

  protected wholeRoom(): boolean {
    // The house is shown whole, like the other rooms, so nothing on its walls or at its edges is cut off.
    return true;
  }

  /** Fixed interactions plus seats on every placed piece we bought. */
  private refreshInteractables() {
    if (!this.fixedIts.length) return;
    const placed = this.homeItems().filter((h) => h.placed && h.id !== this.holding?.id);
    this.interactables = [...this.fixedIts, ...this.seatsFor(placed)];
  }

  protected onSeated(pose: SeatPose) {
    if (pose === 'lie') {
      this.zzzTimer = 0.6;
      pick(['You snuggle under the duvet. So cosy.', 'A little rest before the next session.', 'Pip curls up at the foot of the bed.'])();
    } else this.hearts(this.player.x, this.player.y - 26, 0xffd36e, 2);
  }

  private warmUp() {
    for (let i = 0; i < 6; i++) this.sparkle(200 + Math.random() * 16, 60, 0xffb347, 20);
    pick(['The fire crackles. Toasty.', 'You hold your hands to the fire. Warm and cosy.'])();
  }

  protected studyElsewhere() {
    this.leave('Library');
  }

  private leave(to: typeof OUTDOORS | 'Library') {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 42, 26, 16);
    // Out of a town house: back on the street in front of its door.
    const hh = this.visit ?? myHousehold()?.id;
    const plots = town.getState().plots;
    // The show home stands on the last free plot.
    const show = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].find((n) => !plots[String(n)]);
    const plot = hh === SHOW_VISIT ? show : hh ? Number(town.getState().households[hh]?.plot) || undefined : undefined;
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(to, { from: 'house', plot }));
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
    const pet = this.petIt;
    // Zzz while lying in bed.
    if (this.sitting && this.seatPose === 'lie') {
      this.zzzTimer -= dt;
      if (this.zzzTimer < 0) {
        this.zzzTimer = 1.4;
        const z = this.add
          .text(this.player.x + 6, this.player.y - 16, 'z', { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '8px', color: '#ffffff', stroke: '#5c4e92', strokeThickness: 2 })
          .setResolution(4)
          .setDepth(8000);
        this.tweens.add({ targets: z, x: z.x + 8, y: z.y - 16, alpha: 0, scale: 1.4, duration: 1600, onComplete: () => z.destroy() });
      }
    }
    pet.x = this.pip.x;
    pet.y = this.pip.y;

    // Embers drift up from the fireplace.
    this.emberTimer -= dt;
    if (this.emberTimer < 0) {
      this.emberTimer = 0.35 + Math.random() * 0.4;
      this.sparkle(202 + Math.random() * 12, 62, Math.random() < 0.5 ? 0xffb347 : 0xffe08a, 10);
    }

    if (!this.leaving && Math.floor((this.player.y - 1) / TILE) >= DOOR.y && Math.abs(this.player.x - (DOOR.x * TILE + 8)) < 10) this.leave(OUTDOORS);
  }
}
