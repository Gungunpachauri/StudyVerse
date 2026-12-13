import Phaser from 'phaser';
import { TILE } from '../../config';
import { bus, pendingWalk, townPicture } from '../events';
import { studyPlace } from '../studyPlace';
import { gameStore } from '../../store/store';
import { buildingHeight, CAFE_ART, HUB_ART, COTTAGE_ART, COTTAGE_STYLES, FENCE, LIBRARY_ART, TI, type BuildingSpec } from '../art/generate';
import { seatAnim } from '../art/people';
import { WorldScene, type Interactable } from './WorldScene';
import { TownLife } from './townLife';
import { buildCorners, type CornerApi } from './townCorners';
import { buildHill, HILL_PX } from './townHill';
import { buildTownGarden } from './townGarden';
import { GARDEN_AREA } from '../world/gardenMap';
import { nameBoard, type SignStyle } from '../world/signs';
import { buildShore, inCircle, onIslet, quietRound } from './townShore';
import type { SkyPhase } from '../sky';
import { myHousehold, town, type TownState } from '../../net/town';
import { peers, someoneSittingAt, type Peer } from '../../net/peers';
import { campfireState, canEnter, firstName, householdStudiedToday, knock, live, townGoal } from '../../net/townLive';
import type { Rect } from '../world/islandMap';
import {
  buildTown,
  CAFE,
  CAFE_DOOR,
  GARDEN_GATE,
  CAMPFIRE_PX,
  PIER_DECK,
  HUB,
  HUB_DOOR,
  cottageStyle,
  FOUNTAIN,
  inTownPond,
  NOTICEBOARD,
  PIER_X,
  PLANTERS,
  STALLS,
  TOWN_BENCHES,
  TOWN_H,
  TOWN_LAMPS,
  TOWN_LIBRARY,
  TOWN_LIBRARY_DOOR,
  PICNICS,
  TOWN_PLOTS,
  TOWN_SPAWN,
  TOWN_W,
  type TownData,
  type TownPlot,
} from '../world/townMap';

let townMap: TownData | null = null;

/** Which cottage design stands on a plot; the lower row is shifted so no two plots one above the other match. */
const styleOf = (p: TownPlot) => cottageStyle(p.n, COTTAGE_STYLES.length);

type Block = (x: number, y: number, w: number, h: number) => Phaser.GameObjects.Zone;

/** What stands on one plot right now; rebuilt when the plot changes hands. */
/** The household id the show home's plot uses (never a real id: those are push keys). */
const SHOW = 'show-home';

interface PlotView {
  /** The household living here (null: a free plot). */
  household: string | null;
  name: string;
  objects: Phaser.GameObjects.GameObject[];
  cottage: Phaser.GameObjects.Image | null;
  /** The doorway: solid unless I may go in (my house, or a visit). */
  door: Phaser.GameObjects.Zone | null;
  mailbox: Phaser.GameObjects.Image | null;
}

/**
 * The town: every household's cottage on its plot with a nameplate and a mailbox, free plots fenced off, and the
 * shared places in the square. Your own door takes you home; other doors open once someone inside lets you in.
 * The fountain flows when the town reaches its weekly goal; windows glow where someone studied today.
 */
export class TownScene extends WorldScene {
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private library!: Phaser.GameObjects.Image;
  private cafe!: Phaser.GameObjects.Image;
  private hub!: Phaser.GameObjects.Image;
  private lamps: Phaser.GameObjects.Image[] = [];
  private benchBacks: Phaser.GameObjects.Image[] = [];
  private benchBlocks: Phaser.GameObjects.Zone[] = [];
  private plotViews: PlotView[] = [];
  private plotIts: Interactable[] = [];
  private baseIts: Interactable[] = [];
  private seat: number | null = null;
  /** Sitting on a bench facing the viewer instead of the view. */
  private benchFront = false;
  private leaving = false;
  private fireflyTimer = 0;
  private smokeTimer = 0;
  private petIt!: Interactable;
  private fountainImg!: Phaser.GameObjects.Image;
  private life!: TownLife;
  private corners: { its: Interactable[]; update: (dt: number) => void } | null = null;
  private shore: { its: Interactable[]; update: (dt: number) => void } | null = null;
  private hill: { its: Interactable[]; update: (dt: number) => void } | null = null;
  private garden: ReturnType<typeof buildTownGarden> | null = null;
  private cornerApi: CornerApi | null = null;

  constructor() {
    super('Town');
  }

  /** Chat bubbles stay off round the fire during Campfire Night's round, and don't carry over the water to the Islet. */
  protected hears(p: Peer): boolean {
    const pose = p.pose;
    if (!pose) return true;
    const meOut = onIslet(this.player.x, this.player.y);
    if (onIslet(pose.x, pose.y) !== meOut) return false;
    return !(pose.sitting && inCircle(pose.x, pose.y) && quietRound(campfireState(live.getState().groups).g));
  }

  /** From the shore you can see the Islet is taken, but not who is out there. */
  protected peerAnonymous(p: Peer): boolean {
    return !!p.pose && onIslet(p.pose.x, p.pose.y) && !onIslet(this.player.x, this.player.y);
  }

  /** Open sea round the island: the camera looks out past the map's edge. */
  protected cameraPad() {
    return 10 * TILE;
  }

  /** Behind the starting page: the Study Garden, its pond and the arbour, drifting gently. */
  protected titleView() {
    return { x: (GARDEN_AREA.x + GARDEN_AREA.w / 2) * TILE, y: (GARDEN_AREA.y + GARDEN_AREA.h / 2) * TILE, drift: 3 * TILE };
  }

  create(data: { from?: 'library' | 'house' | 'cafe' | 'hub' | 'garden' | 'garden-west'; plot?: number }) {
    this.leaving = false;
    this.seat = null;
    this.lamps = [];
    this.benchBacks = [];
    this.benchBlocks = [];
    this.plotViews = [];
    this.plotIts = [];
    this.glows = [];
    const map = (townMap ??= buildTown());
    const W = TOWN_W * TILE;
    const H = TOWN_H * TILE;

    const tilemap = this.make.tilemap({ data: map.ground, tileWidth: TILE, tileHeight: TILE });
    const tiles = tilemap.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    const ground = tilemap.createLayer(0, tiles, 0, 0)!;
    ground.setDepth(-10);
    ground.setCollision([TI.water]);
    // A sandy rim round every shore, with a darker line where the water deepens (as the design boards draw it):
    // painted under the ground, so it shows past the grass edges' rounded corners and out over the shallows.
    if (!this.textures.exists('town-beach')) {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      const landAt = (x: number, y: number) => {
        const t = map.ground[y]?.[x];
        return t !== undefined && t !== TI.water && t !== TI.bridge;
      };
      const shore: [number, number][] = [];
      for (let y = 0; y < TOWN_H; y++)
        for (let x = 0; x < TOWN_W; x++)
          if (landAt(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => !landAt(x + dx, y + dy))) shore.push([x, y]);
      for (const [pad, col] of [[5, '#5f9fb3'], [4, '#ecd9a6']] as [number, string][]) {
        g.fillStyle = col;
        for (const [x, y] of shore) {
          g.beginPath();
          g.roundRect(x * TILE - pad, y * TILE - pad, TILE + pad * 2, TILE + pad * 2, pad + 1);
          g.fill();
        }
      }
      this.textures.addCanvas('town-beach', c);
    }
    this.add.image(0, 0, 'town-beach').setOrigin(0).setDepth(-10.5);
    // The sea runs on past the map's edge, as far as the camera may look.
    const SEA = this.cameraPad();
    const water = this.add.tileSprite(-SEA, -SEA, W + 2 * SEA, H + 2 * SEA, 'water', 0).setOrigin(0).setDepth(-11);
    let waterFrame = 0;
    this.time.addEvent({ delay: 320, loop: true, callback: () => water.setFrame((waterFrame = (waterFrame + 1) % 4)) });

    for (const f of map.flowers) this.add.image(f.x * TILE + 6 + (f.x % 3) * 2, f.y * TILE + 7 + (f.y % 2) * 2, 'flower', f.frame).setDepth(-5);

    this.solids = this.physics.add.staticGroup();
    const block: Block = (x, y, w, h) => {
      const z = this.add.zone(x + w / 2, y + h / 2, w, h);
      this.solids.add(z);
      return z;
    };
    const stand = (key: string, x: number, y: number, frame?: number) =>
      this.add
        .image(x * TILE + 8, y * TILE + 16, key, frame)
        .setOrigin(0.5, 1)
        .setDepth(y * TILE + 14);
    for (const t of map.trees) {
      stand(t.blossom ? 'tree-blossom' : t.fruit ? 'tree-fruit' : 'tree', t.x, t.y);
      block(t.x * TILE + 4, t.y * TILE + 9, 8, 6);
    }
    for (const b of map.bushes) {
      stand('bush', b.x, b.y, b.berries ? 0 : 1);
      block(b.x * TILE + 3, b.y * TILE + 8, 10, 6);
    }
    for (const p of map.props) {
      stand('props', p.x, p.y, p.frame);
      if (p.solid) block(p.x * TILE + 3, p.y * TILE + 9, 10, 6);
    }
    // Market stalls and planters on the plaza.
    for (const st of STALLS) {
      this.add.image(st.x * TILE, (st.y + 1) * TILE, 'stall', st.frame).setOrigin(0, 1).setDepth((st.y + 1) * TILE - 2);
      block(st.x * TILE + 1, st.y * TILE + 2, 30, 13);
    }
    for (const pl of PLANTERS) {
      this.add.image(pl.x * TILE + 8, (pl.y + 1) * TILE, 'planter').setOrigin(0.5, 1).setDepth((pl.y + 1) * TILE - 2);
      block(pl.x * TILE + 1, pl.y * TILE + 6, 14, 10);
    }
    // The pier's planks over the water, and posts at its end.
    for (let y = map.pier.y0; y < map.pier.deck; y++)
      for (const x of [PIER_X - 1, PIER_X, PIER_X + 1]) this.add.image(x * TILE, y * TILE, 'bridge', y === map.pier.y0 ? 0 : 1).setOrigin(0).setDepth(-8);
    // The deck at its end (its seats are in townCorners).
    this.add.image((PIER_X - (PIER_DECK.w >> 1)) * TILE, map.pier.deck * TILE, 'pier-deck').setOrigin(0).setDepth(-8);

    // ---- The square: library, café, fountain, noticeboard ----
    this.library = this.building('library', TOWN_LIBRARY, block, TOWN_LIBRARY_DOOR.x);
    this.cafe = this.building('cafe', CAFE, block, CAFE_DOOR.x);
    this.hub = this.building('hub', HUB, block, HUB_DOOR.x);
    this.route = [];
    this.cleanups.push(bus.on('walk-to', (d) => this.walkTo(d)));
    // The map's picture: once everything has drawn, and again when a plot changes.
    this.time.delayedCall(1200, () => this.snapTown());
    if (pendingWalk.to) {
      const to = pendingWalk.to;
      pendingWalk.to = null;
      this.time.delayedCall(350, () => this.walkTo(to));
    }
    // The round cobbled circle the fountain stands in (as on the design board), with flowers round the basin.
    this.add.image((FOUNTAIN.x + 1) * TILE, (FOUNTAIN.y + 1) * TILE + 4, 'fountain-plaza').setDepth(-7);
    for (const [fx, fy, fr] of [[-30, 14, 1], [28, 12, 4], [-24, -8, 5], [30, -6, 2]] as [number, number, number][])
      this.add.image((FOUNTAIN.x + 1) * TILE + fx, (FOUNTAIN.y + 1) * TILE + fy, 'flower', fr).setDepth((FOUNTAIN.y + 1) * TILE + fy);
    this.fountainImg = this.add
      .image((FOUNTAIN.x + 1) * TILE, (FOUNTAIN.y + 2) * TILE, 'fountain-dry')
      .setOrigin(0.5, 1)
      .setDepth((FOUNTAIN.y + 2) * TILE - 4);
    block(FOUNTAIN.x * TILE - 6, FOUNTAIN.y * TILE + 10, 44, 20);
    this.time.addEvent({
      delay: 260,
      loop: true,
      callback: () => this.goalMet() && this.sparkle((FOUNTAIN.x + 1) * TILE - 6 + Math.random() * 12, FOUNTAIN.y * TILE + 14 + Math.random() * 6, 0xd6f1ff, 6),
    });
    this.add
      .image(NOTICEBOARD.x * TILE + 8, (NOTICEBOARD.y + 1) * TILE + 2, 'noticeboard')
      .setOrigin(0.5, 1)
      .setDepth((NOTICEBOARD.y + 1) * TILE);
    block(NOTICEBOARD.x * TILE - 2, NOTICEBOARD.y * TILE + 10, 20, 6);

    // ---- The park and the meadow ----
    this.buildPark(map, block);
    // The allotments, the campfire and boat dock, and the café terrace.
    this.corners = buildCorners((this.cornerApi = {
      scene: this,
      block,
      sitOn: (x, y, pose, depth, sx, sy) => this.sitOn(x, y, pose, depth, sx, sy),
      partnerAt: (x, y, dx, dy) => this.partnerAt(x, y, dx, dy),
      addLight: (x, y, size, alpha) => this.addLight(x, y, size, alpha),
      sparkle: (x, y, color, rise) => this.sparkle(x, y, color, rise),
      seatsFor: (pieces) => this.seatsFor(pieces),
      player: () => this.player,
      sitting: () => this.sitting,
      dock: map.dock,
      pier: map.pier,
      isLand: (x, y) => map.isLand(x, y),
      size: { w: W, h: H, sea: this.cameraPad() },
      onCleanup: (fn) => this.onCleanup(fn),
      freeze: (on) => {
        this.frozen = on;
        (this.player.body as Phaser.Physics.Arcade.Body).enable = !on;
      },
    }));
    this.shore = buildShore(this.cornerApi!);
    this.hill = buildHill(this.cornerApi!);
    this.garden = buildTownGarden({ ...this.cornerApi!, studying: () => this.studying && gameStore.getState().active?.pausedAt === null });
    // The Study Garden's rose arch at the plaza end of the park, with its sign.
    const gx = GARDEN_GATE.x * TILE + 8;
    const gy = (GARDEN_GATE.y + 1) * TILE - 2;
    this.add.image(gx, gy, 'garden-gate').setOrigin(0.5, 1).setDepth(gy);
    block(gx - 20, gy - 8, 8, 8);
    block(gx + 12, gy - 8, 8, 8);
    block(gx - 20, gy - 26, 40, 10);
    // Name boards: one on each public building's roof edge, over its door, and on the places you can't tell at a
    // glance (the noticeboard, the garden, the campfire, the hill).
    const eave = (r: { y: number; h: number }, door: { x: number }, wallH: number, name: string, style: SignStyle) =>
      nameBoard(this, (door.x + 0.5) * TILE, (r.y + r.h) * TILE - wallH + 4, name, { style, size: 6, depth: (r.y + r.h) * TILE + 1 });
    eave(TOWN_LIBRARY, TOWN_LIBRARY_DOOR, 50, 'Inkwell Library', 'wood');
    eave(CAFE, CAFE_DOOR, 44, 'Honeypot Café', 'rose');
    eave(HUB, HUB_DOOR, 44, 'Brightdesk Hall', 'mint');
    const nbTop = (NOTICEBOARD.y + 1) * TILE + 2 - 26;
    nameBoard(this, NOTICEBOARD.x * TILE + 8, nbTop + 4, 'Town Crier', { style: 'wood', size: 5, depth: (NOTICEBOARD.y + 1) * TILE + 1 });
    nameBoard(this, gx, gy - 25, 'The Study Garden', { style: 'mint', size: 5, depth: gy + 1 });
    nameBoard(this, CAMPFIRE_PX.x, CAMPFIRE_PX.y - 44, 'Ember Circle', { style: 'wood', size: 6, hang: true, depth: CAMPFIRE_PX.y - 36 });
    nameBoard(this, HILL_PX.x + 50, HILL_PX.y - 50, 'Starwatch Hill', { style: 'night', size: 5, depth: HILL_PX.y - 12 });
    for (const l of TOWN_LAMPS) {
      this.lamps.push(stand('lamp', l.x, l.y, 0));
      block(l.x * TILE + 5, l.y * TILE + 11, 6, 5);
    }

    // ---- The plots ----
    this.refreshPlots();

    const s = town.getState();
    const mine = this.myPlot(s);
    const back = data.from === 'house' && data.plot ? TOWN_PLOTS.find((p) => p.n === data.plot) : null;
    const spawn =
      data.from === 'library'
        ? { x: TOWN_LIBRARY_DOOR.x * TILE + 8, y: (TOWN_LIBRARY_DOOR.y + 1) * TILE + 14 }
        : data.from === 'garden' || data.from === 'garden-west'
          ? { x: GARDEN_GATE.x * TILE + 8, y: (GARDEN_GATE.y + 1) * TILE + 12 }
        : data.from === 'cafe' || data.from === 'hub'
          ? { x: (data.from === 'hub' ? HUB_DOOR : CAFE_DOOR).x * TILE + 8, y: ((data.from === 'hub' ? HUB_DOOR : CAFE_DOOR).y + 1) * TILE + 14 }
          : back
            ? { x: back.door.x * TILE + 8, y: (back.door.y + 1) * TILE + 14 }
            : mine
          ? { x: mine.door.x * TILE + 8, y: (mine.door.y + 1) * TILE + 14 }
          : { x: TOWN_SPAWN.x * TILE + 8, y: TOWN_SPAWN.y * TILE + 12 };
    let homeKnown = !!mine || !!data.from;
    this.setupWorld(W, H, spawn.x, spawn.y, 'down');
    this.physics.add.collider(this.player, ground);
    this.physics.add.collider(this.player, this.solids);

    this.addLights();
    this.life = new TownLife(this, map);
    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.baseIts = [
      ...TOWN_BENCHES.map((b, i) => ({ x: b.x * TILE + 16, y: b.sea ? b.y * TILE - 4 : (b.y + 1) * TILE + 6, r: 20, label: 'Sit on the bench', seat: true, act: () => this.sitOnBench(i) })),
      ...PICNICS.map((pc) => ({
        x: pc.x * TILE + (pc.seats === 2 ? 18 : pc.seats === 4 ? 26 : 34),
        y: pc.y * TILE + (pc.seats === 2 ? 30 : 42),
        r: 26,
        label: `Sit on the picnic blanket (for ${pc.seats})`,
        seat: true,
        act: () => this.picnic(pc),
      })),
      { x: (FOUNTAIN.x + 1) * TILE, y: (FOUNTAIN.y + 2) * TILE + 6, r: 24, label: 'Look at the Wellspring', act: () => this.fountain() },
      { x: NOTICEBOARD.x * TILE + 8, y: (NOTICEBOARD.y + 1) * TILE + 8, r: 20, label: 'Read the Town Crier', act: () => bus.emit('open-notices') },
      ...(this.corners?.its ?? []),
      ...(this.shore?.its ?? []),
      ...(this.hill?.its ?? []),
      ...(this.garden?.its ?? []),
      { x: GARDEN_GATE.x * TILE + 8, y: (GARDEN_GATE.y + 1) * TILE + 6, r: 18, label: 'The Study Garden · seats and who is here', act: () => bus.emit('open-garden-sign') },
    ];
    this.interactables = [...this.baseIts, ...this.plotIts];

    this.onCleanup(
      gameStore.subscribe((st, prev) => {
        if (st.xp !== prev.xp) this.pip.play(`pip-idle-${this.pipTier()}`);
      }),
    );
    this.onCleanup(
      town.subscribe((st, prev) => {
        if (st.plots !== prev.plots || st.households !== prev.households || st.me !== prev.me || st.members !== prev.members) {
          this.refreshPlots();
          // The town loaded after I arrived on the plaza: if I haven't walked off yet, start at my own door instead.
          const home = this.myPlot(st);
          if (home && !homeKnown && Math.hypot(this.player.x - spawn.x, this.player.y - spawn.y) < 4) {
            this.player.setPosition(home.door.x * TILE + 8, (home.door.y + 1) * TILE + 14);
            this.resetTrail();
          }
          if (home) homeKnown = true;
        }
      }),
    );
    // Lit windows, the mailbox flag and the fountain follow the town's live state.
    this.onCleanup(
      live.subscribe((st, prev) => {
        if (st.people !== prev.people || st.mail !== prev.mail || st.visits !== prev.visits || st.knocking !== prev.knocking) {
          this.plotIts = TOWN_PLOTS.flatMap((p, i) => this.plotInteractables(p, this.plotViews[i], myHousehold()?.id ?? null));
          this.interactables = [...this.baseIts, ...this.plotIts];
          this.onSky(this.phase);
        }
      }),
    );
    // Study on any bench or the picnic blanket. Mid-session (after a reload): back to where you were studying.
    const place = studyPlace();
    const away = !!gameStore.getState().active && place.scene !== 'Town';
    this.studyAnywhere(place.scene === 'Town' ? place : undefined, !away);
    if (away) this.time.delayedCall(10, () => this.goInside(place.scene === 'Cafe' ? 'Cafe' : place.scene === 'Hub' ? 'Hub' : place.scene === 'House' ? 'House' : 'Library'));
    bus.emit('scene', 'island');
  }

  /** Draws a building and its walls; with a door column, that column stays open so you can walk in. */
  private building(key: string, r: Rect, block: Block, doorX?: number) {
    const img = this.add
      .image((r.x + r.w / 2) * TILE, (r.y + r.h) * TILE, key)
      .setOrigin(0.5, 1)
      .setDepth((r.y + r.h) * TILE);
    const top = r.y * TILE + 4;
    const h = r.h * TILE - 4;
    const zones: Phaser.GameObjects.Zone[] = [];
    if (doorX === undefined) zones.push(block(r.x * TILE, top, r.w * TILE, h));
    else {
      zones.push(block(r.x * TILE, top, (doorX - r.x) * TILE, h));
      zones.push(block((doorX + 1) * TILE, top, (r.x + r.w - doorX - 1) * TILE, h));
      zones.push(block(doorX * TILE, top, TILE, h - TILE));
    }
    return Object.assign(img, { zones });
  }

  private buildPark(map: TownData, block: Block) {
    // Lily pads on the pond, and a couple of reeds.
    let reeds = 0;
    for (const c of map.pondEdge) {
      const h = Math.abs(Math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1;
      if (h < 0.3) this.add.image(c.x * TILE, c.y * TILE, 'pond', 2).setOrigin(0).setDepth(c.y * TILE + 4);
      else if (h > 0.85 && reeds < 3) {
        this.add.image(c.x * TILE, c.y * TILE, 'pond', 3 + reeds).setOrigin(0).setDepth(-8);
        reeds++;
      }
    }
    for (let y = 0; y < TOWN_H; y++)
      for (let x = 0; x < TOWN_W; x++) {
        if (!inTownPond(x, y) || map.pondEdge.some((c) => c.x === x && c.y === y)) continue;
        const h = Math.abs(Math.sin(x * 4.1 + y * 9.7) * 9631.3) % 1;
        if (h < 0.25) this.add.image(x * TILE, y * TILE, 'pond', h < 0.12 ? 0 : 1).setOrigin(0).setDepth(-8);
      }
    TOWN_BENCHES.forEach((b) => {
      const x = b.x * TILE + 16;
      this.add.image(x, b.y * TILE + 14, 'bench').setOrigin(0.5, 1).setDepth(b.y * TILE + 2);
      this.benchBacks.push(
        this.add
          .image(x, b.y * TILE + 19, 'bench-back')
          .setOrigin(0.5, 1)
          .setDepth(b.y * TILE + 30)
          .setVisible(false),
      );
      this.benchBlocks.push(block(x - 15, b.y * TILE + 4, 30, 10));
    });
    for (const pc of PICNICS) this.add.image(pc.x * TILE, pc.y * TILE, pc.seats === 2 ? 'picnic' : `picnic-${pc.seats}`).setOrigin(0).setDepth(-4);
  }

  // ---------------- plots ----------------

  private myPlot(s: TownState = town.getState()): TownPlot | null {
    const plot = myHousehold(s)?.plot;
    return plot ? (TOWN_PLOTS.find((p) => String(p.n) === plot) ?? null) : null;
  }

  /** Redraw any plot whose household (or its name) changed: a cottage with a nameplate, or a fenced free plot. */
  private refreshPlots() {
    const s = town.getState();
    const myHh = myHousehold(s)?.id ?? null;
    // The last free plot holds the show home: anyone can walk in and see what a house looks like inside.
    const showN = [...TOWN_PLOTS].reverse().find((p) => !s.plots[String(p.n)])?.n;
    TOWN_PLOTS.forEach((p, i) => {
      const hhId = s.plots[String(p.n)] ?? (p.n === showN ? SHOW : null);
      const hh = hhId && hhId !== SHOW ? s.households[hhId] : null;
      const name = hhId === SHOW ? 'Show home' : hh ? (hhId === myHh ? `${hh.name} (you)` : hh.name) : '';
      const old = this.plotViews[i];
      if (old && old.household === hhId && old.name === name) return;
      old?.objects.forEach((o) => o.destroy());
      this.plotViews[i] = hhId ? this.drawCottage(p, name) : this.drawFreePlot(p);
      this.plotViews[i].household = hhId;
      this.plotViews[i].name = name;
    });
    this.glows = this.glows.filter((g) => g.active);
    this.plotIts = TOWN_PLOTS.flatMap((p, i) => this.plotInteractables(p, this.plotViews[i], myHh));
    if (this.baseIts.length) this.time.delayedCall(300, () => this.snapTown());
    if (this.baseIts.length) this.interactables = [...this.baseIts, ...this.plotIts];
    this.onSky(this.phase);
  }

  private drawCottage(p: TownPlot, name: string): PlotView {
    const objects: Phaser.GameObjects.GameObject[] = [];
    const key = `cottage-${styleOf(p)}`;
    const zones: Phaser.GameObjects.Zone[] = [];
    const blockHere: Block = (x, y, w, h) => {
      const z = this.add.zone(x + w / 2, y + h / 2, w, h);
      this.solids.add(z);
      zones.push(z);
      return z;
    };
    // The door column is open; the doorway itself is solid until I may go in (checked every frame).
    const cottage = this.building(key, p.house, blockHere, p.door.x);
    const door = blockHere(p.door.x * TILE, p.door.y * TILE, TILE, TILE);
    objects.push(cottage, ...zones);
    objects.push(this.nameplate(p, name, false));
    const mailbox = this.add
      .image((p.door.x + 1) * TILE + 8, (p.door.y + 2) * TILE - 1, 'mailbox', 0)
      .setOrigin(0.5, 1)
      .setDepth((p.door.y + 2) * TILE - 2);
    objects.push(mailbox, blockHere((p.door.x + 1) * TILE + 5, (p.door.y + 1) * TILE + 10, 6, 5));
    const left = p.house.x * TILE;
    const bottom = (p.house.y + p.house.h) * TILE;
    const style = COTTAGE_STYLES[styleOf(p)];
    const wallTop = bottom - style.wallH;
    for (const [wx, wy] of style.windows) objects.push(this.addLight(left + wx, wallTop + wy, 30));
    objects.push(this.addLight(left + style.door, bottom - 4, 44, 0.6));
    // Lower-row houses have a back garden on the middle street: a vegetable patch, different on every plot.
    if (p.n > 6)
      for (let dx = 1; dx < p.house.w - 1; dx++)
        for (const y of [p.area.y, p.area.y + 1]) {
          const frame = (p.n + dx + y) % 4;
          objects.push(this.add.image((p.house.x + dx) * TILE + 8, y * TILE + 14, 'crops', frame).setOrigin(0.5, 1).setDepth(y * TILE + 10));
        }
    return { household: null, name, objects, cottage, door, mailbox };
  }

  private drawFreePlot(p: TownPlot): PlotView {
    const objects: Phaser.GameObjects.GameObject[] = [];
    // A low fence around where the cottage will stand, open at the front.
    const r = p.house;
    const x0 = r.x;
    const x1 = r.x + r.w - 1;
    const y0 = r.y + 1;
    const y1 = r.y + r.h - 1;
    const fence = (x: number, y: number, frame: number, wall: 'h' | 'v') => {
      objects.push(this.add.image(x * TILE, y * TILE, 'fences', frame).setOrigin(0).setDepth(y * TILE + 12));
      const z = wall === 'h' ? this.add.zone(x * TILE + 8, y * TILE + 11, TILE, 6) : this.add.zone(x * TILE + 8, y * TILE + 8, 6, TILE);
      this.solids.add(z);
      objects.push(z);
    };
    for (let x = x0; x <= x1; x++) fence(x, y0, x === x0 ? FENCE.tl : x === x1 ? FENCE.tr : FENCE.h, 'h');
    for (let y = y0 + 1; y < y1; y++) {
      fence(x0, y, FENCE.v, 'v');
      fence(x1, y, FENCE.v, 'v');
    }
    // The front, with a gap where the path comes in.
    for (let x = x0; x <= x1; x++) {
      const d = x - p.door.x;
      if (Math.abs(d) <= 1) continue;
      fence(x, y1, x === x0 ? FENCE.bl : x === x1 ? FENCE.br : d === -2 ? FENCE.endR : d === 2 ? FENCE.endL : FENCE.h, 'h');
    }
    objects.push(this.nameplate(p, `Plot ${p.n} · free`, true));
    // Ready, not empty: chalk corners where the cottage will stand, flowers in the corners, an empty mailbox, and a
    // sign inside the gate saying who the plot is waiting for.
    const chalk = this.add.graphics().setDepth(-5);
    chalk.lineStyle(1, 0xfbf7ee, 0.8);
    const [cl, ct, cr, cb] = [(x0 + 1) * TILE + 3, (y0 + 1) * TILE + 2, x1 * TILE - 3, y1 * TILE - 3];
    for (const [cx, cy, sx, sy] of [[cl, ct, 1, 1], [cr, ct, -1, 1], [cl, cb, 1, -1], [cr, cb, -1, -1]]) {
      chalk.lineBetween(cx, cy, cx + sx * 7, cy);
      chalk.lineBetween(cx, cy, cx, cy + sy * 7);
    }
    objects.push(chalk);
    for (const [dx, dy] of [[1, 1], [r.w - 2, 1], [1, y1 - y0 - 1], [r.w - 2, y1 - y0 - 1]])
      objects.push(this.add.image((x0 + dx) * TILE, (y0 + dy) * TILE, 'flower', (p.n + dx + dy) % 5).setOrigin(0).setDepth(-5));
    const mailbox = this.add
      .image((p.door.x + 1) * TILE + 8, (p.door.y + 2) * TILE - 1, 'mailbox', 0)
      .setOrigin(0.5, 1)
      .setDepth((p.door.y + 2) * TILE - 2);
    const sign = this.add
      .image((p.door.x - 1) * TILE + 8, p.door.y * TILE + 4, 'sign')
      .setOrigin(0.5, 1)
      .setScale(0.8)
      .setDepth(p.door.y * TILE + 4);
    const mbBlock = this.add.zone((p.door.x + 1) * TILE + 8, (p.door.y + 1) * TILE + 12, 6, 5);
    this.solids.add(mbBlock);
    objects.push(mailbox, sign, mbBlock);
    return { household: null, name: '', objects, cottage: null, door: null, mailbox: null };
  }

  /** A little wooden board by the path with the household's name on it. */
  private nameplate(p: TownPlot, text: string, free: boolean) {
    return this.add
      .text(p.sign.x * TILE + 14, p.sign.y * TILE + 12, text.length > 22 ? `${text.slice(0, 21)}…` : text, {
        fontFamily: 'Pixelify Sans, sans-serif',
        fontSize: '8px',
        color: free ? '#f3e5c2' : '#fff6dc',
        backgroundColor: free ? '#8f7a62' : '#90625d',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(1, 1)
      .setResolution(4)
      .setDepth(p.sign.y * TILE + 14);
  }

  private plotInteractables(p: TownPlot, view: PlotView, myHh: string | null): Interactable[] {
    const at = { x: p.door.x * TILE + 8, y: (p.door.y + 1) * TILE + 4, r: 16 };
    if (view.household === SHOW) return [{ ...at, label: 'Peek inside the show home', act: () => this.goInside('House', { demo: true }) }];
    if (!view.household) {
      return [
        {
          ...at,
          r: 18,
          label: 'Read the sign',
          act: () => bus.emit('open-free-plot', p.n),
        },
      ];
    }
    const hh = view.household;
    const mailAt = { x: (p.door.x + 1) * TILE + 8, y: (p.door.y + 2) * TILE + 2, r: 12 };
    if (hh === myHh) {
      const n = live.getState().mail.length;
      return [{ ...mailAt, label: n ? `Check your mailbox (${n} ${n === 1 ? 'note' : 'notes'})` : 'Check your mailbox', act: () => bus.emit('open-mail', '') }];
    }
    const name = town.getState().households[hh]?.name ?? 'a neighbour';
    const door: Interactable = canEnter(hh)
      ? { ...at, label: `The door is open: walk in to visit`, act: () => {} }
      : live.getState().knocking[hh]
        ? { ...at, label: 'Waiting at the door...', act: () => bus.emit('toast', `You knocked at ${name}. Someone will come to the door.`) }
        : {
            ...at,
            label: `Knock at ${name}`,
            act: () => {
              this.sparkle(p.door.x * TILE + 8, p.door.y * TILE + 6, 0xffe6a8, 8);
              knock(hh)
                .then((r) => {
                  if (r === 'nobody') bus.emit('toast', `Nobody is home at ${name} right now. You could leave a note in their mailbox.`);
                  else if (r === 'sent') bus.emit('toast', `Knock knock! You knocked at ${name}.`);
                })
                .catch(() => bus.emit('toast', 'The knock did not reach them. Try again in a moment.'));
            },
          };
    return [door, { ...mailAt, label: `Leave a note for ${name}`, act: () => bus.emit('open-mail', hh) }];
  }

  // ---------------- places ----------------

  private goalMet() {
    const g = townGoal();
    return g.done >= g.target;
  }

  private fountain() {
    for (let i = 0; i < 8; i++) this.sparkle((FOUNTAIN.x + 1) * TILE - 10 + Math.random() * 20, FOUNTAIN.y * TILE + 12, 0xfff3a0, 18);
    const g = townGoal();
    const h = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
    bus.emit(
      'toast',
      g.done >= g.target
        ? `The fountain is flowing! Together the town focused ${h(g.done)} this week.`
        : `The town goal: ${h(g.done)} of ${h(g.target)} of focus this week. The fountain flows when the town gets there together.`,
    );
  }

  private sitOnBench(i: number) {
    const b = TOWN_BENCHES[i];
    const x = b.x * TILE + 16;
    const left = someoneSittingAt('island', x - 7, b.y * TILE + 12, 4, 8);
    const right = someoneSittingAt('island', x + 7, b.y * TILE + 12, 4, 8);
    const middle = someoneSittingAt('island', x, b.y * TILE + 12, 4, 8);
    if ((left && right) || (middle && (left || right))) {
      bus.emit('toast', 'This bench is full. Try the other one.');
      return;
    }
    const side = left || middle ? 7 : right ? -7 : 0;
    this.seat = i;
    this.sitting = true;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.enable = false;
    this.benchFront = false;
    this.seatPose = 'desk';
    this.player.setPosition(x + side, b.y * TILE + 12).play(seatAnim(this.myKey, 'desk'));
    this.dir = 'up';
    this.pip.setPosition(x + (side < 0 ? -24 : 24), b.y * TILE + 16).setFlipX(side >= 0);
    this.benchBacks[i].setVisible(true);
    // On the shore walk you sit facing the sea.
    if (b.sea) this.turnAround();
    if (!gameStore.getState().active)
      bus.emit('toast', `You sit and watch ${b.sea ? 'the sea' : i < 2 ? 'the pond' : 'the square'} for a while. Press R to turn around, F to focus here, E or move to stand up.`);
  }

  // Outdoors you study at a bench or the blanket you're near; far from any, at the library.
  protected studyReach() {
    return 120;
  }

  protected studyElsewhere() {
    this.goInside('Library');
  }

  /** On a bench: turn between watching the view (back to you) and facing you. */
  protected turnAround() {
    if (this.seat === null) return;
    this.benchFront = !this.benchFront;
    this.seatPose = this.benchFront ? 'front' : 'desk';
    this.dir = this.benchFront ? 'down' : 'up';
    this.player.play(seatAnim(this.myKey, this.seatPose));
    // Facing front, the sitter's feet hang over the front of the seat: 4px lower than from behind.
    this.player.y += this.benchFront ? 4 : -4;
    this.benchBacks[this.seat].setVisible(!this.benchFront);
  }

  protected leaveSeat() {
    super.leaveSeat();
    this.garden?.stood();
  }

  protected standUp() {
    if (this.seat === null) return super.standUp(); // the picnic blanket, the garden's seats
    this.benchFront = false;
    const b = TOWN_BENCHES[this.seat];
    this.benchBacks[this.seat].setVisible(false);
    this.seat = null;
    this.sitting = false;
    (this.player.body as Phaser.Physics.Arcade.Body).enable = true;
    this.player.setPosition(this.player.x, b.sea ? b.y * TILE - 4 : (b.y + 1) * TILE + 12);
    this.dir = b.sea ? 'up' : 'down';
    this.resetTrail();
  }

  private picnic(pc: (typeof PICNICS)[number]) {
    const px = pc.x * TILE;
    const py = pc.y * TILE;
    if (!this.sitAtPicnic(px, py, pc.seats)) return;
    if (gameStore.getState().active) return;
    this.hearts(this.player.x, py + 4, 0xffd36e, 5);
    const near = peers.getState().list.filter((p) => p.pose?.scene === 'island' && Math.hypot(p.pose.x - this.player.x, p.pose.y - this.player.y) < 50);
    bus.emit('toast', near.length ? `A picnic with ${near.map((p) => firstName(p.name)).join(' and ')}. The apples are extra sweet today.` : 'A picnic by the pond. Press Study now to focus out here in the sun.');
  }

  private goInside(key: 'Library' | 'House' | 'Cafe' | 'Hub', data: { visit?: string; demo?: boolean } = {}) {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 23, 56, 71);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(key, { from: 'island', ...data }));
  }

  private addLights() {
    const lights = (r: Rect, s: BuildingSpec) => {
      const left = r.x * TILE;
      const bottom = (r.y + r.h) * TILE;
      const wallTop = bottom - s.wallH;
      for (const [wx, wy] of s.windows) this.addLight(left + wx, wallTop + wy, 34);
      this.addLight(left + s.door, bottom - 4, 52, 0.6);
    };
    lights(TOWN_LIBRARY, LIBRARY_ART);
    lights(CAFE, CAFE_ART);
    lights(HUB, HUB_ART);
    for (const l of TOWN_LAMPS) this.addLight(l.x * TILE + 8, l.y * TILE - 8, 60, 0.6);
    this.applySky();
  }

  protected onSky(phase: SkyPhase) {
    const lit = phase !== 'day';
    this.library?.setTexture(lit ? 'library-lit' : 'library');
    this.cafe?.setTexture(lit ? 'cafe-lit' : 'cafe');
    this.hub?.setTexture(lit ? 'hub-lit' : 'hub');
    this.lamps.forEach((l) => l.setFrame(lit ? 1 : 0));
    const myHh = myHousehold()?.id;
    TOWN_PLOTS.forEach((p, i) => {
      const v = this.plotViews[i];
      // Windows glow where someone studied today, and everywhere people live once it gets dark.
      if (v?.cottage?.active && v.household) v.cottage.setTexture(`cottage-${styleOf(p)}${lit || householdStudiedToday(v.household) ? '-lit' : ''}`);
      if (v?.mailbox?.active) v.mailbox.setFrame(v.household === myHh && live.getState().mail.length ? 1 : 0);
    });
    this.fountainImg?.setTexture(this.goalMet() ? 'fountain' : 'fountain-dry');
    this.glows.forEach((g) => g.active && g.setVisible(lit));
  }

  /** Smoke from the chimneys of the houses people live in. */
  private smoke() {
    const roofW = COTTAGE_ART.tiles * TILE + 4;
    TOWN_PLOTS.forEach((p, i) => {
      const chimney = COTTAGE_STYLES[styleOf(p)].chimney;
      if (!this.plotViews[i]?.cottage || !chimney || Math.random() < 0.5) return;
      const bottom = (p.house.y + p.house.h) * TILE;
      const x = p.house.x * TILE - 2 + (chimney === 'left' ? 19 : roofW - 21);
      const top = bottom - buildingHeight(COTTAGE_ART);
      const puff = this.add
        .image(x + Math.random() * 3, top + 2, 'px')
        .setTint(0xf0ece6)
        .setAlpha(0.8)
        .setDepth(bottom + 60);
      this.tweens.add({ targets: puff, x: puff.x + 10, y: puff.y - 22, alpha: 0, scale: 3, duration: 2600, onComplete: () => puff.destroy() });
    });
  }

  protected assistDoor(vx: number, vy: number, dt: number) {
    const row = Math.floor((this.player.y - 1) / TILE);
    const doors = [TOWN_LIBRARY_DOOR, CAFE_DOOR, HUB_DOOR, ...this.openPlots().map((o) => o.plot.door)];
    for (const door of doors) {
      const cx = door.x * TILE + 8;
      if (vy < 0 && Math.abs(vx) < 0.6 && row === door.y + 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
    }
  }

  /** Plots whose door I may go through: my own house, and houses that let me in. */
  private openPlots(): { plot: TownPlot; hh: string }[] {
    return TOWN_PLOTS.flatMap((plot, i) => {
      const hh = this.plotViews[i]?.household;
      return hh && (hh === SHOW || canEnter(hh)) ? [{ plot, hh }] : [];
    });
  }

  private route: { x: number; y: number }[] = [];

  /** Photograph the whole town for the map: ground, buildings, trees and props, without people, tags or lights. */
  private snapTown() {
    const w = TOWN_W * TILE;
    const h = TOWN_H * TILE;
    const key = 'town-picture';
    if (this.textures.exists(key)) this.textures.remove(key);
    const dt = this.textures.addDynamicTexture(key, w, h);
    if (!dt) return;
    const people = new Set<unknown>([this.player, this.pip]);
    const shown = this.children.list
      .filter((o) => {
        const g = o as Phaser.GameObjects.GameObject & { visible?: boolean; depth: number };
        return g.visible !== false && g.depth < 8000 && !(o instanceof Phaser.GameObjects.Text) && !(o instanceof Phaser.GameObjects.Sprite) && !(o instanceof Phaser.GameObjects.Zone) && !people.has(o);
      })
      .sort((a, b) => (a as unknown as { depth: number }).depth - (b as unknown as { depth: number }).depth);
    dt.draw(shown);
    dt.render();
    dt.snapshot((img) => {
      if (img instanceof HTMLImageElement) Object.assign(townPicture, { url: img.src, w, h });
      this.textures.remove(key);
    });
  }
  private leg: { x: number; y: number } | null = null;

  protected onManualMove() {
    this.route = [];
  }

  /** The map's "Walk there": a breadth-first path over free tiles to the tile below a door, then walk it. */
  private walkTo(door: { x: number; y: number }) {
    const map = townMap!;
    const bodies = [...this.physics.world.staticBodies];
    const free = (x: number, y: number) => {
      if (!map.isLand(x, y)) return false;
      const cx = x * TILE + 8;
      const cy = y * TILE + 12;
      return !bodies.some((b) => cx + 4 > b.x && cx - 4 < b.x + b.width && cy > b.y && cy - 4 < b.y + b.height);
    };
    const start = { x: Math.floor(this.player.x / TILE), y: Math.floor((this.player.y - 1) / TILE) };
    const goal = { x: door.x, y: door.y + 1 };
    const key = (x: number, y: number) => y * TOWN_W + x;
    const from = new Map<number, number>([[key(start.x, start.y), -1]]);
    const queue = [start];
    while (queue.length) {
      const c = queue.shift()!;
      if (c.x === goal.x && c.y === goal.y) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: c.x + dx, y: c.y + dy };
        const k = key(n.x, n.y);
        if (n.x < 0 || n.y < 0 || n.x >= TOWN_W || n.y >= TOWN_H || from.has(k) || !(free(n.x, n.y) || (n.x === goal.x && n.y === goal.y))) continue;
        from.set(k, key(c.x, c.y));
        queue.push(n);
      }
    }
    if (!from.has(key(goal.x, goal.y))) return bus.emit('toast', 'No way through from here. Try walking a little first.');
    const path: { x: number; y: number }[] = [];
    for (let k = key(goal.x, goal.y); k !== -1 && k !== key(start.x, start.y); k = from.get(k)!) path.unshift({ x: (k % TOWN_W) * TILE + 8, y: Math.floor(k / TOWN_W) * TILE + 12 });
    // Then step up through the door.
    path.push({ x: door.x * TILE + 8, y: door.y * TILE + 8 });
    // Keep only the corners, so the walk is a few long straight legs.
    this.route = path.filter((p, i) => i === path.length - 1 || !(i > 0 && (path[i - 1].x === p.x) === (p.x === path[i + 1].x) && (path[i - 1].y === p.y) === (p.y === path[i + 1].y)));
    this.leg = null;
  }

  protected tick(dt: number) {
    // Walking a route: on to the next corner when close to this one (or when stopped).
    if (this.route.length && (!this.leg || !this.walking() || Math.hypot(this.leg.x - this.player.x, this.leg.y - this.player.y) < 4)) {
      this.leg = this.route.shift()!;
      this.walkTowards(this.leg.x, this.leg.y);
    }
    this.life?.update(dt, this.phase === 'night');
    this.corners?.update(dt);
    this.shore?.update(dt);
    this.hill?.update(dt);
    this.garden?.update(dt);
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 1) / TILE);
    if (tx === TOWN_LIBRARY_DOOR.x && ty === TOWN_LIBRARY_DOOR.y) this.goInside('Library');
    if (tx === CAFE_DOOR.x && ty === CAFE_DOOR.y) this.goInside('Cafe');
    if (tx === HUB_DOOR.x && ty === HUB_DOOR.y) this.goInside('Hub');
    const myHh = myHousehold()?.id;
    for (const { plot, hh } of this.openPlots()) if (tx === plot.door.x && ty === plot.door.y) this.goInside('House', hh === SHOW ? { demo: true } : hh === myHh ? {} : { visit: hh });
    // Doorways I may not go through stay solid.
    this.plotViews.forEach((v) => {
      if (v?.door?.body) (v.door.body as Phaser.Physics.Arcade.StaticBody).enable = !(v.household && (v.household === SHOW || canEnter(v.household)));
    });

    TOWN_BENCHES.forEach((b, i) => {
      const x = b.x * TILE + 16;
      const someone = someoneSittingAt('island', x, b.y * TILE + 12, 16, 8);
      this.benchBacks[i].setVisible((this.seat === i && !this.benchFront) || someone);
      (this.benchBlocks[i].body as Phaser.Physics.Arcade.StaticBody).enable = this.seat !== i;
    });

    this.smokeTimer -= dt;
    if (this.smokeTimer < 0) {
      this.smokeTimer = 0.45;
      this.smoke();
    }
    if (this.phase === 'night') {
      this.fireflyTimer -= dt;
      if (this.fireflyTimer < 0) {
        this.fireflyTimer = 0.4;
        const view = this.cameras.main.worldView;
        const f = this.add
          .image(view.x + Math.random() * view.width, view.y + Math.random() * view.height, 'px')
          .setTint(0xfff3a0)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(9002)
          .setAlpha(0);
        this.tweens.add({ targets: f, alpha: 1, x: f.x + Phaser.Math.Between(-20, 20), y: f.y + Phaser.Math.Between(-14, 14), duration: 2000, yoyo: true, onComplete: () => f.destroy() });
      }
    }
  }
}
