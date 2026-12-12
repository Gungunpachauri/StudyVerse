import Phaser from 'phaser';
import { TILE } from '../../config';
import { bus } from '../events';
import { studyPlace } from '../studyPlace';
import { gameStore } from '../../store/store';
import { buildingHeight, CAFE_ART, COTTAGE_ART, COTTAGE_STYLES, FENCE, LIBRARY_ART, TI, type BuildingSpec } from '../art/generate';
import { seatAnim } from '../art/people';
import { WorldScene, type Interactable } from './WorldScene';
import { TownLife } from './townLife';
import type { SkyPhase } from '../sky';
import { myHousehold, town, type TownState } from '../../net/town';
import { peers, someoneSittingAt } from '../../net/peers';
import { canEnter, firstName, householdStudiedToday, knock, live, townGoal } from '../../net/townLive';
import type { Rect } from '../world/islandMap';
import {
  buildTown,
  CAFE,
  CAFE_DOOR,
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
  TOWN_PICNIC,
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

  constructor() {
    super('Town');
  }

  create(data: { from?: 'library' | 'house' | 'cafe'; plot?: number }) {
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
    const water = this.add.tileSprite(0, 0, W, H, 'water', 0).setOrigin(0).setDepth(-11);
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
      stand(t.fruit ? 'tree-fruit' : 'tree', t.x, t.y);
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
    for (let y = map.pier.y0; y <= map.pier.y1; y++) this.add.image(PIER_X * TILE, y * TILE, 'bridge', y === map.pier.y0 ? 0 : 1).setOrigin(0).setDepth(-8);
    for (const dx of [-5, 5]) this.add.rectangle(PIER_X * TILE + 8 + dx, (map.pier.y1 + 1) * TILE - 2, 2, 5, 0x754c60).setDepth((map.pier.y1 + 1) * TILE);

    // ---- The square: library, café, fountain, noticeboard ----
    this.library = this.building('library', TOWN_LIBRARY, block, TOWN_LIBRARY_DOOR.x);
    this.cafe = this.building('cafe', CAFE, block, CAFE_DOOR.x);
    this.fountainImg = this.add
      .image((FOUNTAIN.x + 1) * TILE, (FOUNTAIN.y + 2) * TILE, 'fountain-dry')
      .setOrigin(0.5, 1)
      .setDepth((FOUNTAIN.y + 2) * TILE - 4);
    block(FOUNTAIN.x * TILE + 1, FOUNTAIN.y * TILE + 10, 30, 20);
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
        : data.from === 'cafe'
          ? { x: CAFE_DOOR.x * TILE + 8, y: (CAFE_DOOR.y + 1) * TILE + 14 }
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
    const petIt: Interactable = (this.petIt = { x: 0, y: 0, r: 16, label: 'Pet Pip', act: () => this.petPip(), when: () => !this.pipAway });
    this.baseIts = [
      ...TOWN_BENCHES.map((b, i) => ({ x: b.x * TILE + 16, y: (b.y + 1) * TILE + 6, r: 20, label: 'Sit on the bench', seat: true, act: () => this.sitOnBench(i) })),
      { x: TOWN_PICNIC.x * TILE + 18, y: TOWN_PICNIC.y * TILE + 30, r: 22, label: 'Sit on the picnic blanket', seat: true, act: () => this.picnic() },
      { x: (FOUNTAIN.x + 1) * TILE, y: (FOUNTAIN.y + 2) * TILE + 6, r: 24, label: 'Look at the fountain', act: () => this.fountain() },
      { x: NOTICEBOARD.x * TILE + 8, y: (NOTICEBOARD.y + 1) * TILE + 8, r: 20, label: 'Read the noticeboard', act: () => bus.emit('open-notices') },
      {
        x: PIER_X * TILE + 8,
        y: (map.pier.y1 + 1) * TILE - 4,
        r: 20,
        label: 'Look out over the sea',
        act: () => {
          const lines = ['The waves are calm. A good place to rest your eyes between sessions.', 'Far off, a sail. Somewhere out there another town is studying too.', 'Pip watches the fish below the planks.'];
          bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);
        },
      },
      petIt,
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
    if (away) this.time.delayedCall(10, () => this.goInside(place.scene === 'Cafe' ? 'Cafe' : place.scene === 'House' ? 'House' : 'Library'));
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
    this.add.image(TOWN_PICNIC.x * TILE, TOWN_PICNIC.y * TILE, 'picnic').setOrigin(0).setDepth(-4);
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
    TOWN_PLOTS.forEach((p, i) => {
      const hhId = s.plots[String(p.n)] ?? null;
      const hh = hhId ? s.households[hhId] : null;
      const name = hh ? (hhId === myHh ? `${hh.name} (you)` : hh.name) : '';
      const old = this.plotViews[i];
      if (old && old.household === hhId && old.name === name) return;
      old?.objects.forEach((o) => o.destroy());
      this.plotViews[i] = hhId ? this.drawCottage(p, name) : this.drawFreePlot(p);
      this.plotViews[i].household = hhId;
      this.plotViews[i].name = name;
    });
    this.glows = this.glows.filter((g) => g.active);
    this.plotIts = TOWN_PLOTS.flatMap((p, i) => this.plotInteractables(p, this.plotViews[i], myHh));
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
    objects.push(this.nameplate(p, `Plot ${p.n}: free`, true));
    // A few sprouts on the empty ground.
    for (const [dx, dy] of [[2, 2], [4, 3], [5, 1]]) objects.push(this.add.image((x0 + dx) * TILE, (y0 + dy) * TILE, 'flower', 5).setOrigin(0).setDepth(-5));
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
    if (!view.household) {
      return [
        {
          ...at,
          r: 18,
          label: 'Look at the free plot',
          act: () => {
            if (myHh && this.myPlot()) bus.emit('toast', `Plot ${p.n} is free. A new household can build their cottage here.`);
            else bus.emit('open-town');
          },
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
    if (!gameStore.getState().active)
      bus.emit('toast', `You sit and watch ${i < 2 ? 'the pond' : 'the square'} for a while. Press Q to turn around, Study now to focus here, E or move to stand up.`);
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

  protected standUp() {
    if (this.seat === null) return super.standUp(); // the picnic blanket
    this.benchFront = false;
    const b = TOWN_BENCHES[this.seat];
    this.benchBacks[this.seat].setVisible(false);
    this.seat = null;
    this.sitting = false;
    (this.player.body as Phaser.Physics.Arcade.Body).enable = true;
    this.player.setPosition(this.player.x, (b.y + 1) * TILE + 12);
    this.dir = 'down';
    this.resetTrail();
  }

  private picnic() {
    if (!this.sitAtPicnic(TOWN_PICNIC.x * TILE, TOWN_PICNIC.y * TILE)) return;
    if (gameStore.getState().active) return;
    this.hearts(TOWN_PICNIC.x * TILE + 18, TOWN_PICNIC.y * TILE + 4, 0xffd36e, 5);
    const near = peers.getState().list.filter((p) => p.pose?.scene === 'island' && Math.hypot(p.pose.x - (TOWN_PICNIC.x * TILE + 18), p.pose.y - (TOWN_PICNIC.y * TILE + 10)) < 60);
    bus.emit('toast', near.length ? `A picnic with ${near.map((p) => firstName(p.name)).join(' and ')}. The apples are extra sweet today.` : 'A picnic in the meadow. Press Study now to focus out here in the sun.');
  }

  private goInside(key: 'Library' | 'House' | 'Cafe', data: { visit?: string } = {}) {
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
    for (const l of TOWN_LAMPS) this.addLight(l.x * TILE + 8, l.y * TILE - 8, 60, 0.6);
    this.applySky();
  }

  protected onSky(phase: SkyPhase) {
    const lit = phase !== 'day';
    this.library?.setTexture(lit ? 'library-lit' : 'library');
    this.cafe?.setTexture(lit ? 'cafe-lit' : 'cafe');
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
    const doors = [TOWN_LIBRARY_DOOR, CAFE_DOOR, ...this.openPlots().map((o) => o.plot.door)];
    for (const door of doors) {
      const cx = door.x * TILE + 8;
      if (vy < 0 && Math.abs(vx) < 0.6 && row === door.y + 1 && Math.abs(this.player.x - cx) < 12) this.player.x += (cx - this.player.x) * Math.min(1, dt * 12);
    }
  }

  /** Plots whose door I may go through: my own house, and houses that let me in. */
  private openPlots(): { plot: TownPlot; hh: string }[] {
    return TOWN_PLOTS.flatMap((plot, i) => {
      const hh = this.plotViews[i]?.household;
      return hh && canEnter(hh) ? [{ plot, hh }] : [];
    });
  }

  protected tick(dt: number) {
    this.life?.update(dt, this.phase === 'night');
    this.petIt.x = this.pip.x;
    this.petIt.y = this.pip.y;
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 1) / TILE);
    if (tx === TOWN_LIBRARY_DOOR.x && ty === TOWN_LIBRARY_DOOR.y) this.goInside('Library');
    if (tx === CAFE_DOOR.x && ty === CAFE_DOOR.y) this.goInside('Cafe');
    const myHh = myHousehold()?.id;
    for (const { plot, hh } of this.openPlots()) if (tx === plot.door.x && ty === plot.door.y) this.goInside('House', hh === myHh ? {} : { visit: hh });
    // Doorways I may not go through stay solid.
    this.plotViews.forEach((v) => {
      if (v?.door?.body) (v.door.body as Phaser.Physics.Arcade.StaticBody).enable = !(v.household && canEnter(v.household));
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
