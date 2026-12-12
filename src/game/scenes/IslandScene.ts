import Phaser from 'phaser';
import { TILE } from '../../config';
import { studyPlace } from '../studyPlace';
import { bus } from '../events';
import { gameStore, MIST_MAX_STEPS } from '../../store/store';
import { REWARD } from '../../logic/rewards';
import { buildingHeight, FENCE, HOUSE_ART, LIBRARY_ART, plotFrame, TI, type BuildingSpec } from '../art/generate';
import { seatAnim } from '../art/people';
import { WorldScene, type Interactable } from './WorldScene';
import type { SkyPhase } from '../sky';
import { together } from '../../net/together';
import {
  BENCHES,
  BRIDGE_X,
  buildIsland,
  COOP,
  FIELD,
  GARDEN,
  GARDEN_GATE,
  HEN_YARD,
  HOUSE,
  HOUSE_DOOR,
  inPond,
  LAMPS,
  LIBRARY,
  LIBRARY_DOOR,
  LOCKED_PLOTS,
  MAP_H,
  MAP_W,
  MIST_START,
  MIST_STEP,
  PADDOCK,
  PICNIC,
  PLOTS,
  SIGN,
  SPAWN,
  STREET_Y,
  type IslandData,
  type Rect,
} from '../world/islandMap';

const island: IslandData = buildIsland();
/** How much mist the player has already watched clear (survives scene changes, not reloads). */
let mistShown: number | null = null;

/** An animal wandering inside a pen. */
interface Critter {
  sprite: Phaser.GameObjects.Sprite;
  area: Rect;
  speed: number;
  anim: 'hen' | 'cow';
  tx: number;
  ty: number;
  wait: number;
}

export class IslandScene extends WorldScene {
  private fogLayer!: Phaser.Tilemaps.TilemapLayer;
  private fogTex!: Phaser.Textures.CanvasTexture;
  private wisps: Phaser.GameObjects.Image[] = [];
  private plots: Phaser.GameObjects.Sprite[] = [];
  private house!: Phaser.GameObjects.Image;
  private library!: Phaser.GameObjects.Image;
  private lamps: Phaser.GameObjects.Image[] = [];
  private benchBacks: Phaser.GameObjects.Image[] = [];
  private benchBlocks: Phaser.GameObjects.Zone[] = [];
  private critters: Critter[] = [];
  private seat: number | null = null;
  /** Sitting on a bench facing the viewer instead of the view. */
  private benchFront = false;
  private moss: Phaser.GameObjects.Sprite | null = null;
  private petIt!: Interactable;
  private mossIt!: Interactable;
  private mistEdge = MIST_START;
  private leaving = false;
  private fireflyTimer = 0;

  constructor() {
    super('Island');
  }

  create(data: { from?: 'library' | 'house' }) {
    this.leaving = false;
    this.seat = null;
    this.lamps = [];
    this.benchBacks = [];
    this.benchBlocks = [];
    this.critters = [];
    this.wisps = [];
    this.moss = null;
    const W = MAP_W * TILE;
    const H = MAP_H * TILE;

    const map = this.make.tilemap({ data: island.ground, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    const ground = map.createLayer(0, tiles, 0, 0)!;
    ground.setDepth(-10);
    ground.setCollision([TI.water]);

    // Animated water under the whole map; the island's grass edges are drawn over it.
    const water = this.add.tileSprite(0, 0, W, H, 'water', 0).setOrigin(0).setDepth(-11);
    let waterFrame = 0;
    this.time.addEvent({ delay: 320, loop: true, callback: () => water.setFrame((waterFrame = (waterFrame + 1) % 4)) });
    this.addRocks();

    // Mist: a second tile layer. Its tiles block walking until they are cleared.
    const s0 = gameStore.getState();
    if (mistShown === null) mistShown = s0.mistSteps;
    this.mistEdge = MIST_START + mistShown * MIST_STEP;
    const fogMap = this.make.tilemap({ data: this.fogData(this.mistEdge), tileWidth: TILE, tileHeight: TILE });
    const fogTiles = fogMap.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    this.fogLayer = fogMap.createLayer(0, fogTiles, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.fogLayer.setCollision([TI.fogFull, TI.fogEdge]);
    // The tile layer only blocks walking; what you see is a soft, painted cloud bank.
    this.fogLayer.setVisible(false);
    if (this.textures.exists('fog-live')) this.textures.remove('fog-live');
    this.fogTex = this.textures.createCanvas('fog-live', W, H)!;
    this.add.image(0, 0, 'fog-live').setOrigin(0).setDepth(7000);
    this.paintFog(this.mistEdge);

    for (const f of island.flowers) this.add.image(f.x * TILE + 6 + (f.x % 3) * 2, f.y * TILE + 7 + (f.y % 2) * 2, 'flower', f.frame).setDepth(-5);

    const solids = this.physics.add.staticGroup();
    const block = (x: number, y: number, w: number, h: number) => {
      const z = this.add.zone(x + w / 2, y + h / 2, w, h);
      solids.add(z);
      return z;
    };
    /** An upright thing standing on tile (x, y): drawn by its bottom centre, sorted by depth. */
    const stand = (key: string, x: number, y: number, frame?: number) =>
      this.add
        .image(x * TILE + 8, y * TILE + 16, key, frame)
        .setOrigin(0.5, 1)
        .setDepth(y * TILE + 14);

    for (const t of island.trees) {
      stand(t.fruit ? 'tree-fruit' : 'tree', t.x, t.y);
      block(t.x * TILE + 4, t.y * TILE + 9, 8, 6);
    }
    for (const b of island.bushes) {
      stand('bush', b.x, b.y, b.berries ? 0 : 1);
      block(b.x * TILE + 3, b.y * TILE + 8, 10, 6);
    }

    // ---- Our house (north-west) ----
    this.house = this.building('house', HOUSE, block, HOUSE_DOOR.x);
    // ---- The library (north-east) ----
    this.library = this.building('library', LIBRARY, block, LIBRARY_DOOR.x);

    // ---- The garden (south-west) ----
    this.buildGarden(block, stand);
    this.plots = PLOTS.map((p, i) =>
      this.add
        .sprite(p.x * TILE + 8, p.y * TILE + 16, 'plot', plotFrame(s0.plots[i].kind, s0.plots[i].stage))
        .setOrigin(0.5, 1)
        .setDepth(p.y * TILE + 6),
    );
    for (const p of LOCKED_PLOTS) this.add.image(p.x * TILE + 8, p.y * TILE + 16, 'plot', 0).setOrigin(0.5, 1).setDepth(p.y * TILE + 6).setAlpha(0.55);

    // ---- The pond (south-middle) ----
    this.buildPond(block);

    // ---- Street lamps and the Mistwood sign ----
    for (const l of LAMPS) {
      this.lamps.push(stand('lamp', l.x, l.y, 0));
      block(l.x * TILE + 5, l.y * TILE + 11, 6, 5);
    }
    stand('sign', SIGN.x, SIGN.y);
    block(SIGN.x * TILE + 4, SIGN.y * TILE + 10, 8, 6);

    const spawn =
      data.from === 'library'
        ? { x: LIBRARY_DOOR.x * TILE + 8, y: (LIBRARY_DOOR.y + 1) * TILE + 14, dir: 'down' as const }
        : data.from === 'house'
          ? { x: HOUSE_DOOR.x * TILE + 8, y: (HOUSE_DOOR.y + 1) * TILE + 14, dir: 'down' as const }
          : { x: SPAWN.x, y: SPAWN.y, dir: 'down' as const };
    this.setupWorld(W, H, spawn.x, spawn.y, spawn.dir);
    this.physics.add.collider(this.player, ground);
    this.physics.add.collider(this.player, this.fogLayer);
    this.physics.add.collider(this.player, solids);

    // Wisps drifting over the mist.
    for (let i = 0; i < 18; i++) {
      const w = this.add
        .image(Phaser.Math.Between(MIST_START * TILE, MAP_W * TILE), Phaser.Math.Between(2 * TILE, (MAP_H - 2) * TILE), 'wisp')
        .setDepth(7001)
        .setAlpha(0.5);
      this.tweens.add({ targets: w, x: w.x + Phaser.Math.Between(-30, 30), y: w.y + Phaser.Math.Between(-10, 10), duration: 4000 + Math.random() * 3000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.wisps.push(w);
    }

    this.spawnMossling();
    this.addWaterSparkles();
    this.addLights();
    this.time.addEvent({ delay: 450, loop: true, callback: () => this.smoke() });

    this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway };
    this.mossIt = { x: 0, y: 0, r: 20, label: 'Say hello to the Mossling', act: () => this.befriend(), when: () => gameStore.getState().mossling === 'found' };
    const toast = (text: string) => () => bus.emit('toast', text);
    this.interactables = [
      ...PLOTS.map((p, i) => ({ x: p.x * TILE + 8, y: p.y * TILE + 12, r: 18, label: 'Tend the garden plot', act: () => this.usePlot(i) })),
      ...LOCKED_PLOTS.map((p) => ({
        x: p.x * TILE + 8,
        y: p.y * TILE + 12,
        r: 14,
        label: 'Look at the empty plot',
        act: toast('An empty plot. More plots open as our island grows.'),
      })),
      ...BENCHES.map((b, i) => ({ x: b.x * TILE + 16, y: (b.y + 1) * TILE + 6, r: 20, label: 'Sit on the bench', seat: true, act: () => this.sitOnBench(i) })),
      { x: PICNIC.x * TILE + 18, y: PICNIC.y * TILE + 30, r: 22, label: 'Sit on the picnic blanket', seat: true, act: () => this.picnic() },
      { x: (COOP.x + 1.5) * TILE, y: (COOP.y + 3) * TILE + 4, r: 22, label: 'Look in the hen house', act: toast('The hens are cosy in here. Maybe there will be eggs one day.') },
      { x: (FIELD.x + FIELD.w / 2) * TILE, y: (FIELD.y + FIELD.h) * TILE + 6, r: 26, label: 'Look at the vegetables', act: toast('Wheat and beetroot, growing slowly in the sun. Harvests come in a later update.') },
      { x: SIGN.x * TILE + 8, y: SIGN.y * TILE + 20, r: 20, label: 'Read the sign', act: () => bus.emit('toast', this.signText()) },
      ...this.critters.map((c) => ({
        x: 0,
        y: 0,
        r: c.anim === 'cow' ? 22 : 14,
        label: c.anim === 'cow' ? 'Pat the cow' : 'Say hi to the hen',
        act: () => {
          this.hearts(c.sprite.x, c.sprite.y - (c.anim === 'cow' ? 24 : 14), 0xff6b8a, 3);
          if (c.anim === 'cow') bus.emit('toast', 'Moo! The cow leans into your hand.');
        },
        critter: c,
      })),
      this.petIt,
      this.mossIt,
    ];

    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (s.plots !== prev.plots) this.refreshPlots();
        if (s.xp !== prev.xp) this.pip.play(`pip-idle-${this.pipTier()}`);
      }),
    );
    // Study on a bench or the picnic blanket. Mid-session (after a reload): back to where you were studying.
    const place = studyPlace();
    const away = !!gameStore.getState().active && place.scene !== 'Island';
    this.studyAnywhere(place.scene === 'Island' ? place : undefined, !away);
    if (away) this.time.delayedCall(10, () => this.goInside(place.scene === 'House' ? 'House' : 'Library'));
    bus.emit('scene', 'island');

    if (gameStore.getState().mistSteps > mistShown) this.time.delayedCall(700, () => this.revealMist());
  }

  /** Draws a building and its walls; with a door column, that column stays open so you can walk in. */
  private building(key: 'house' | 'library', r: Rect, block: (x: number, y: number, w: number, h: number) => unknown, doorX?: number) {
    const img = this.add
      .image((r.x + r.w / 2) * TILE, (r.y + r.h) * TILE, key)
      .setOrigin(0.5, 1)
      .setDepth((r.y + r.h) * TILE);
    const top = r.y * TILE + 4;
    const h = r.h * TILE - 4;
    if (doorX === undefined) block(r.x * TILE, top, r.w * TILE, h);
    else {
      block(r.x * TILE, top, (doorX - r.x) * TILE, h);
      block((doorX + 1) * TILE, top, (r.x + r.w - doorX - 1) * TILE, h);
      block(doorX * TILE, top, TILE, h - TILE);
    }
    return img;
  }

  private buildGarden(block: (x: number, y: number, w: number, h: number) => unknown, stand: (key: string, x: number, y: number, frame?: number) => Phaser.GameObjects.Image) {
    const g = GARDEN;
    const right = g.x + g.w - 1;
    const bottom = g.y + g.h - 1;
    const fence = (x: number, y: number, frame: number) => this.add.image(x * TILE, y * TILE, 'fences', frame).setOrigin(0).setDepth(y * TILE + 12);
    for (let x = g.x; x <= right; x++) {
      const gate = x >= GARDEN_GATE.x && x < GARDEN_GATE.x + GARDEN_GATE.w;
      if (!gate) {
        const frame = x === g.x ? FENCE.tl : x === right ? FENCE.tr : x === GARDEN_GATE.x - 1 ? FENCE.endR : x === GARDEN_GATE.x + GARDEN_GATE.w ? FENCE.endL : FENCE.h;
        fence(x, g.y, frame);
        block(x * TILE, g.y * TILE + 8, TILE, 6);
      }
      fence(x, bottom, x === g.x ? FENCE.bl : x === right ? FENCE.br : FENCE.h);
      block(x * TILE, bottom * TILE + 8, TILE, 6);
    }
    for (let y = g.y + 1; y < bottom; y++) {
      fence(g.x, y, FENCE.v);
      fence(right, y, FENCE.v);
      block(g.x * TILE + 5, y * TILE, 6, TILE);
      block(right * TILE + 5, y * TILE, 6, TILE);
    }

    // Vegetable field: crops on every tile of the tilled patch.
    for (let y = FIELD.y; y < FIELD.y + FIELD.h; y++)
      for (let x = FIELD.x; x < FIELD.x + FIELD.w; x++) {
        const beet = x >= FIELD.x + Math.floor(FIELD.w / 2) + 1;
        const frame = (beet ? 2 : 0) + ((x * 7 + y * 3) % 3 === 0 ? 0 : 1);
        this.add.image(x * TILE + 8, y * TILE + 14, 'crops', frame).setOrigin(0.5, 1).setDepth(y * TILE + 10);
      }

    // Hen house with hens, and a cow in the paddock.
    this.add
      .image(COOP.x * TILE, (COOP.y + 3) * TILE, 'coop')
      .setOrigin(0, 1)
      .setDepth((COOP.y + 3) * TILE - 4);
    block(COOP.x * TILE + 4, (COOP.y + 1) * TILE, 40, 2 * TILE - 6);
    for (let i = 0; i < 4; i++) this.addCritter('hen', HEN_YARD, 12);
    this.addCritter('cow', PADDOCK, 8);
    // A little fence between the hens and the cow.
    for (let y = PADDOCK.y - 1; y < GARDEN.y + GARDEN.h - 1; y++) {
      this.add.image((PADDOCK.x - 1) * TILE, y * TILE, 'fences', FENCE.v).setOrigin(0).setDepth(y * TILE + 12);
      block((PADDOCK.x - 1) * TILE + 5, y * TILE, 6, TILE);
    }
    stand('bush', GARDEN.x + 1, GARDEN.y + 1, 0);
    stand('bush', right - 1, GARDEN.y + 1, 0);
  }

  private addCritter(kind: 'hen' | 'cow', area: Rect, speed: number) {
    const x = (area.x + Math.random() * area.w) * TILE;
    const y = (area.y + 0.5 + Math.random() * (area.h - 0.5)) * TILE;
    const sprite = this.add.sprite(x, y, kind === 'hen' ? 'chicken' : 'cow', 0).setOrigin(0.5, kind === 'hen' ? 0.85 : 0.8);
    sprite.play({ key: `${kind}-idle`, startFrame: Math.floor(Math.random() * 2) });
    this.critters.push({ sprite, area, speed, anim: kind, tx: x, ty: y, wait: Math.random() * 3 });
  }

  private buildPond(block: (x: number, y: number, w: number, h: number) => Phaser.GameObjects.Zone) {
    const { y0, y1 } = island.bridge;
    for (let y = y0; y <= y1; y++) this.add.image(BRIDGE_X * TILE, y * TILE, 'bridge', y === y0 ? 0 : y === y1 ? 2 : 1).setOrigin(0).setDepth(-8);

    // Lily pads on open water, reeds along the shore, a couple of rocks and a log.
    let rocks = 0;
    for (const c of island.pondEdge) {
      if (Math.abs(c.x - BRIDGE_X) < 2) continue;
      const h = Math.abs(Math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1;
      if (h < 0.3) this.add.image(c.x * TILE, c.y * TILE, 'pond', 2).setOrigin(0).setDepth(c.y * TILE + 4);
      else if (h > 0.9 && rocks < 3) {
        this.add.image(c.x * TILE, c.y * TILE, 'pond', rocks === 2 ? 5 : 3 + rocks).setOrigin(0).setDepth(-8);
        rocks++;
      }
    }
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) {
        if (!inPond(x, y) || island.pondEdge.some((c) => c.x === x && c.y === y) || Math.abs(x - BRIDGE_X) < 2) continue;
        const h = Math.abs(Math.sin(x * 4.1 + y * 9.7) * 9631.3) % 1;
        if (h < 0.22) this.add.image(x * TILE, y * TILE, 'pond', h < 0.11 ? 0 : 1).setOrigin(0).setDepth(-8);
      }

    // Two benches on the south shore, looking out over the water.
    BENCHES.forEach((b) => {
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
    this.add.image(PICNIC.x * TILE, PICNIC.y * TILE, 'picnic').setOrigin(0).setDepth(-4);
  }

  private sitOnBench(i: number) {
    const b = BENCHES[i];
    const x = b.x * TILE + 16;
    // Two people can share a bench: take the free half.
    const pose = together.getState().partner?.online ? together.getState().partner?.pose : null;
    const partnerHere = !!pose?.sitting && pose.scene === 'island' && Math.abs(pose.x - x) < 16 && Math.abs(pose.y - (b.y * TILE + 12)) < 8;
    const side = partnerHere ? (pose!.x <= x ? 7 : -7) : 0;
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
    if (!gameStore.getState().active) bus.emit('toast', 'You sit and watch the water for a while. Press Q to turn around, Study now to focus here, E or move to stand up.');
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

  protected studyReach() {
    return 120;
  }

  protected studyElsewhere() {
    this.goToLibrary();
  }

  protected standUp() {
    if (this.seat === null) return super.standUp(); // the picnic blanket
    this.benchFront = false;
    const b = BENCHES[this.seat];
    this.benchBacks[this.seat].setVisible(false);
    this.seat = null;
    this.sitting = false;
    (this.player.body as Phaser.Physics.Arcade.Body).enable = true;
    this.player.setPosition(this.player.x, (b.y + 1) * TILE + 12);
    this.dir = 'down';
    this.resetTrail();
  }

  private picnic() {
    if (!this.sitAtPicnic(PICNIC.x * TILE, PICNIC.y * TILE)) return;
    if (gameStore.getState().active) return;
    this.hearts(PICNIC.x * TILE + 18, PICNIC.y * TILE + 4, 0xffd36e, 5);
    const p = together.getState().partner;
    bus.emit('toast', p?.online ? `A picnic with ${p.name}. The apples are extra sweet today.` : 'A picnic spot for two. Bring your partner next time!');
  }

  private fogData(edge: number): number[][] {
    return Array.from({ length: MAP_H }, (_, y) =>
      Array.from({ length: MAP_W }, (_, x) => {
        const e = edge + island.mistWobble[y];
        if (x < e - 1) return -1;
        if (x === e - 1) return TI.fogFade;
        if (x === e) return TI.fogEdge;
        return TI.fogFull;
      }),
    );
  }

  /** Paint the mist with a wavy, soft left edge at column `edge`. */
  private paintFog(edge: number) {
    const ctx = this.fogTex.context;
    const W = MAP_W * TILE;
    const H = MAP_H * TILE;
    const wob = island.mistWobble;
    ctx.clearRect(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      const r = Math.min(MAP_H - 1, Math.floor(y / TILE));
      const r2 = Math.min(MAP_H - 1, r + 1);
      const t = (y % TILE) / TILE;
      const w = wob[r] * (1 - t) + wob[r2] * t + 0.35 * Math.sin(y / 9);
      const e = (edge + w) * TILE;
      const g = ctx.createLinearGradient(e - 26, 0, e + 22, 0);
      g.addColorStop(0, 'rgba(234,240,246,0)');
      g.addColorStop(1, 'rgba(234,240,246,0.95)');
      ctx.fillStyle = g;
      ctx.fillRect(Math.floor(e - 26), y, W, 1);
    }
    // Soft puffs along the edge so it reads as cloud, not a wall.
    for (let i = 0; i < MAP_H * 2; i++) {
      const y = (i + 0.5) * (TILE / 2);
      const x = (edge + wob[Math.floor(i / 2)]) * TILE + Math.sin(i * 2.3) * 6;
      const rad = 9 + Math.abs(Math.sin(i * 1.7)) * 7;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(246,249,252,0.75)');
      g.addColorStop(1, 'rgba(246,249,252,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    this.fogTex.refresh();
  }

  private revealMist() {
    const target = gameStore.getState().mistSteps;
    if (mistShown === null || target <= mistShown) return;
    bus.emit('toast', 'The mist is pulling back...');
    const from = this.mistEdge;
    const to = MIST_START + target * MIST_STEP;
    mistShown = target;
    this.cameras.main.pan(Math.min(to, MAP_W - 6) * TILE, this.player.y, 900, 'Sine.easeInOut', false, (_c, done) => {
      if (done) this.time.delayedCall(1800, () => this.cameras.main.pan(this.player.x, this.player.y, 700, 'Sine.easeInOut', false, (_c2, back) => back && this.cameras.main.startFollow(this.player, true, 0.2, 0.2)));
    });
    this.cameras.main.stopFollow();
    let col = from;
    this.time.addEvent({
      delay: 260,
      repeat: to - from - 1,
      callback: () => {
        col++;
        this.mistEdge = col;
        const data = this.fogData(col);
        for (let y = 0; y < MAP_H; y++)
          for (let x = col - 3; x <= col + 1; x++) {
            if (x < 0 || x >= MAP_W) continue;
            const idx = data[y][x];
            if (idx === -1) this.fogLayer.removeTileAt(x, y);
            else this.fogLayer.putTileAt(idx, x, y);
          }
        this.paintFog(col);
        for (let i = 0; i < 6; i++) this.sparkle(col * TILE + Math.random() * 16, Phaser.Math.Between(6, MAP_H - 6) * TILE, 0xfff7c2, 20);
        this.wisps.forEach((w) => w.x < (col + 1) * TILE && this.tweens.add({ targets: w, alpha: 0, duration: 600 }));
        if (col >= to) this.spawnMossling(true);
      },
    });
  }

  private signText() {
    const s = gameStore.getState();
    if (s.mistSteps >= MIST_MAX_STEPS) return 'The Mistwood. You have cleared all of the mist for now. A little market will open here in a later update.';
    return 'The Mistwood. The mist pulls back each time you finish a session with "Explore the mist".';
  }

  private spawnMossling(announce = false) {
    const s = gameStore.getState();
    if (s.mossling === 'hidden' || this.moss) return;
    const x = (MIST_START + 1) * TILE + 8;
    const y = (STREET_Y + 3) * TILE + 12;
    this.moss = this.add.sprite(x, y, 'moss', 0).setOrigin(0.5, 1).play('moss-bounce');
    if (s.mossling === 'friend') this.moss.setPosition(this.player.x - 20, this.player.y + 4);
    if (announce) {
      bus.emit('toast', 'Something small and green is hiding where the mist was...');
      this.hearts(x, y - 12, 0x8fd46f, 3);
    }
  }

  private befriend() {
    if (!this.moss) return;
    gameStore.getState().befriendMossling();
    this.hearts(this.moss.x, this.moss.y - 12, 0x8fd46f, 6);
    bus.emit('toast', 'The Mossling joined you! Creatures live in the mist and become friends as you explore.');
  }

  private usePlot(i: number) {
    const s = gameStore.getState();
    const p = s.plots[i];
    if (p.kind) {
      const names = { rose: 'rose', tulip: 'tulip', sun: 'sunflower', bell: 'bluebell', gold: 'golden bloom' } as const;
      const n = names[p.kind];
      bus.emit(
        'toast',
        p.stage >= 3 ? `A ${n} in full bloom, grown from your focus time.` : `A ${n} sprout. It grows a stage each time you finish a session with "Grow the garden".`,
      );
      return;
    }
    const r = s.plant(i);
    const msg = {
      rare: 'You planted a rare golden seed from a milestone!',
      planted: 'You planted a seed. Choose "Grow the garden" at the desk to help it grow.',
      bought: `You bought a seed for ${REWARD.seedPrice} coins and planted it.`,
      'no-coins': `Seeds cost ${REWARD.seedPrice} coins. Finish a focus session to earn some.`,
      occupied: '',
    }[r];
    if (msg) bus.emit('toast', msg);
    if (r !== 'no-coins' && r !== 'occupied') {
      for (let k = 0; k < 6; k++) this.sparkle(PLOTS[i].x * TILE + 4 + Math.random() * 8, PLOTS[i].y * TILE + 10, 0x8fd46f);
    }
  }

  private refreshPlots() {
    const s = gameStore.getState();
    this.plots.forEach((sprite, i) => sprite.setFrame(plotFrame(s.plots[i].kind, s.plots[i].stage)));
  }

  private goToLibrary() {
    this.goInside('Library');
  }

  private goInside(key: 'Library' | 'House') {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(220, 23, 56, 71);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(key, { from: 'island' }));
  }

  private addWaterSparkles() {
    for (let i = 0; i < 70; i++) {
      const x = Phaser.Math.Between(0, MAP_W - 1);
      const y = Phaser.Math.Between(0, MAP_H - 1);
      if (island.isLand(x, y)) continue;
      const sp = this.add.image(x * TILE + Phaser.Math.Between(2, 12), y * TILE + Phaser.Math.Between(3, 12), 'sparkle').setDepth(-9).setAlpha(0);
      this.tweens.add({ targets: sp, alpha: 1, x: sp.x + 3, duration: 1200 + Math.random() * 1200, yoyo: true, repeat: -1, delay: Math.random() * 2000 });
    }
  }

  private addLights() {
    // Window and door lights, from the same layout the building images are drawn with.
    const lights = (r: Rect, s: BuildingSpec) => {
      const left = r.x * TILE;
      const bottom = (r.y + r.h) * TILE;
      const wallTop = bottom - s.wallH;
      for (const [wx, wy] of s.windows) this.addLight(left + wx, wallTop + wy, 34);
      this.addLight(left + s.door, bottom - 4, 52, 0.6);
    };
    lights(HOUSE, HOUSE_ART);
    lights(LIBRARY, LIBRARY_ART);
    for (const l of LAMPS) this.addLight(l.x * TILE + 8, l.y * TILE - 8, 60, 0.6);
  }

  /** A few mossy rocks bobbing in the shallows around the island. */
  private addRocks() {
    let placed = 0;
    for (let i = 0; i < 600 && placed < 12; i++) {
      const x = Math.floor(Math.abs(Math.sin(i * 91.7)) * MAP_W);
      const y = Math.floor(Math.abs(Math.sin(i * 37.3)) * MAP_H);
      if (inPond(x, y)) continue;
      const shore = [-2, 2].some((d) => island.isLand(x + d, y) || island.isLand(x, y + d));
      if (island.isLand(x, y) || !shore || [-1, 1].some((d) => island.isLand(x + d, y) || island.isLand(x, y + d))) continue;
      this.add.sprite(x * TILE + 8, y * TILE + 8, 'rock', 0).setDepth(-9).play({ key: 'rock-bob', startFrame: i % 6 });
      placed++;
    }
  }

  protected onSky(phase: SkyPhase) {
    const lit = phase !== 'day';
    this.house?.setTexture(lit ? 'house-lit' : 'house');
    this.library?.setTexture(lit ? 'library-lit' : 'library');
    this.lamps.forEach((l) => l.setFrame(lit ? 1 : 0));
  }

  private smoke() {
    // The chimney sits near the right end of the roof (see drawBuilding).
    const roofW = HOUSE_ART.tiles * TILE + 4;
    const x = HOUSE.x * TILE - 2 + roofW - 21;
    const top = (HOUSE.y + HOUSE.h) * TILE - buildingHeight(HOUSE_ART);
    const p = this.add
      .image(x + Math.random() * 3, top + 2, 'px')
      .setTint(0xf0ece6)
      .setAlpha(0.8)
      .setDepth((HOUSE.y + HOUSE.h) * TILE + 60);
    this.tweens.add({ targets: p, x: p.x + 10, y: p.y - 22, alpha: 0, scale: 3, duration: 2600, onComplete: () => p.destroy() });
  }

  protected assistDoor(vx: number, vy: number, dt: number) {
    const row = Math.floor((this.player.y - 1) / TILE);
    for (const door of [LIBRARY_DOOR, HOUSE_DOOR]) {
      const cx = door.x * TILE + 8;
      if (vy < 0 && Math.abs(vx) < 0.6 && row === door.y + 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
    }
  }

  private updateCritters(dt: number) {
    for (const c of this.critters) {
      const dx = c.tx - c.sprite.x;
      const dy = c.ty - c.sprite.y;
      const d = Math.hypot(dx, dy);
      if (d < 1) {
        c.wait -= dt;
        c.sprite.play(`${c.anim}-idle`, true);
        if (c.wait <= 0) {
          c.tx = (c.area.x + Math.random() * c.area.w) * TILE;
          c.ty = (c.area.y + 0.5 + Math.random() * (c.area.h - 0.5)) * TILE;
          c.wait = 1.5 + Math.random() * 4;
        }
      } else {
        const m = Math.min(d, c.speed * dt);
        c.sprite.x += (dx / d) * m;
        c.sprite.y += (dy / d) * m;
        if (Math.abs(dx) > 0.5) c.sprite.setFlipX(dx < 0);
        c.sprite.play(`${c.anim}-walk`, true);
      }
      c.sprite.setDepth(c.sprite.y);
    }
  }

  protected tick(dt: number) {
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 1) / TILE);
    if (tx === LIBRARY_DOOR.x && ty === LIBRARY_DOOR.y) this.goToLibrary();
    if (tx === HOUSE_DOOR.x && ty === HOUSE_DOOR.y) this.goInside('House');

    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    for (const it of this.interactables) {
      const c = (it as Interactable & { critter?: Critter }).critter;
      if (c) {
        it.x = c.sprite.x;
        it.y = c.sprite.y;
      }
    }
    if (this.moss) {
      this.mossIt.x = this.moss.x;
      this.mossIt.y = this.moss.y;
      if (gameStore.getState().mossling === 'friend') this.followTrail(this.moss, 24, 80, dt);
      this.moss.setDepth(this.moss.y);
    }
    this.updateCritters(dt);

    // Bench backs: over me while I sit, and over my partner while they sit on a bench.
    const pose = together.getState().partner?.online ? together.getState().partner?.pose : null;
    BENCHES.forEach((b, i) => {
      const x = b.x * TILE + 16;
      const partnerHere = !!pose?.sitting && pose.scene === 'island' && Math.abs(pose.x - x) < 16 && Math.abs(pose.y - (b.y * TILE + 12)) < 8;
      this.benchBacks[i].setVisible((this.seat === i && !this.benchFront) || partnerHere);
      // While someone sits, the bench is not a wall for walking past.
      (this.benchBlocks[i].body as Phaser.Physics.Arcade.StaticBody).enable = this.seat !== i;
    });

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
