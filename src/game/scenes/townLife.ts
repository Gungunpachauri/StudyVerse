import Phaser from 'phaser';
import { TILE } from '../../config';
import { randomLook, type Dir } from '../../logic/people';
import { ensurePerson, PERSON_SCALE, personAnim } from '../art/people';
import type { Rect } from '../world/islandMap';
import { EAST_X, FARM, inTownPond, LOWER_Y, MIDDLE_Y, TOWN_H, TOWN_POND, TOWN_W, UPPER_Y, WEST_X, type TownData } from '../world/townMap';

// What moves in the town besides the players: townsfolk strolling the streets, hens and a cow on the farm, ducks and
// fish in the pond, butterflies over the flowers, birds and cloud shadows passing over. Purely for looks: nothing
// here is synced or saved, and nothing blocks anyone's way.

/** A wanderer inside a pen. */
interface Critter {
  sprite: Phaser.GameObjects.Sprite;
  area: Rect;
  speed: number;
  kind: 'hen' | 'cow';
  tx: number;
  ty: number;
  wait: number;
}

/** A townsperson walking from crossing to crossing along the streets. */
interface Walker {
  sprite: Phaser.GameObjects.Sprite;
  key: string;
  at: number;
  to: number;
  wait: number;
  dir: Dir;
}

const rand = Phaser.Math.FloatBetween;

/** Street crossings: columns where the streets meet the avenues and the plaza, on each street's middle line. */
function streetGraph() {
  const xs = [WEST_X + 1, 20, 38, 56, EAST_X + 1].map((x) => x * TILE);
  const ys = [UPPER_Y, MIDDLE_Y, LOWER_Y].map((y) => (y + 1) * TILE + 6);
  const nodes = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const links: number[][] = nodes.map(() => []);
  const id = (r: number, c: number) => r * xs.length + c;
  for (let r = 0; r < ys.length; r++)
    for (let c = 0; c < xs.length; c++) {
      if (c + 1 < xs.length) links[id(r, c)].push(id(r, c + 1)), links[id(r, c + 1)].push(id(r, c));
      // Only the two avenues run north to south.
      if (r + 1 < ys.length && (c === 0 || c === xs.length - 1)) links[id(r, c)].push(id(r + 1, c)), links[id(r + 1, c)].push(id(r, c));
    }
  // The plaza hangs off the middle street, in front of the fountain.
  nodes.push({ x: 39 * TILE, y: 31 * TILE });
  const plaza = nodes.length - 1;
  links.push([id(1, 2)]);
  links[id(1, 2)].push(plaza);
  return { nodes, links };
}

export class TownLife {
  private critters: Critter[] = [];
  private walkers: Walker[] = [];
  private ducks: { sprite: Phaser.GameObjects.Sprite; vx: number; vy: number; turn: number }[] = [];
  private flies: { sprite: Phaser.GameObjects.Sprite; home: { x: number; y: number }; t: number; speed: number }[] = [];
  private clouds: Phaser.GameObjects.Image[] = [];
  private graph = streetGraph();
  private rippleTimer = 2;
  private birdTimer = 4;
  private leafTimer = 1;
  private gone = false;

  constructor(
    private scene: Phaser.Scene,
    private map: TownData,
  ) {
    this.farm();
    this.pondLife();
    this.butterflies();
    this.cloudShadows();
    this.townsfolk(5);
    scene.events.once('shutdown', () => (this.gone = true));
  }

  // ---------- the farm ----------

  private farm() {
    const s = this.scene;
    const r = FARM;
    s.add.image(r.x * TILE + 2, (r.y + 2) * TILE, 'coop').setOrigin(0, 1).setDepth((r.y + 2) * TILE);
    // The pen's fence: posts all round, the coop in the top-left corner.
    const fence = (x: number, y: number, frame: number) => s.add.image(x * TILE, y * TILE, 'fences', frame).setOrigin(0).setDepth(y * TILE + 12);
    const x0 = r.x - 1;
    const x1 = r.x + r.w;
    const y0 = r.y - 1;
    const y1 = r.y + r.h;
    for (let x = x0; x <= x1; x++) {
      fence(x, y0, x === x0 ? 1 : x === x1 ? 3 : 14);
      fence(x, y1, x === x0 ? 9 : x === x1 ? 11 : 14);
    }
    for (let y = y0 + 1; y < y1; y++) {
      fence(x0, y, 4);
      fence(x1, y, 4);
    }
    const yard: Rect = { x: r.x + 3, y: r.y, w: r.w - 3, h: r.h };
    for (let i = 0; i < 3; i++) this.critter('hen', yard, 'chicken', 14);
    this.critter('cow', { x: r.x + 3, y: r.y + 1, w: r.w - 3, h: r.h - 1 }, 'cow', 8);
  }

  private critter(kind: 'hen' | 'cow', area: Rect, key: string, speed: number) {
    const x = (area.x + rand(0.3, area.w - 0.3)) * TILE;
    const y = (area.y + rand(0.5, area.h)) * TILE;
    const sprite = this.scene.add.sprite(x, y, key, 0).setOrigin(0.5, 1).setDepth(y);
    sprite.play(`${kind}-idle`);
    this.critters.push({ sprite, area, speed, kind, tx: x, ty: y, wait: rand(0, 3) });
  }

  // ---------- the pond ----------

  private pondLife() {
    for (let i = 0; i < 3; i++) {
      const x = (TOWN_POND.cx + rand(-2, 2)) * TILE;
      const y = (TOWN_POND.cy + rand(-1, 1)) * TILE;
      const sprite = this.scene.add.sprite(x, y, 'duck', 0).setDepth(-6);
      sprite.play('duck-swim');
      this.ducks.push({ sprite, vx: rand(-1, 1), vy: rand(-0.4, 0.4), turn: rand(2, 5) });
    }
  }

  private ripple() {
    for (let tries = 0; tries < 10; tries++) {
      const tx = TOWN_POND.cx + rand(-TOWN_POND.rx, TOWN_POND.rx);
      const ty = TOWN_POND.cy + rand(-TOWN_POND.ry, TOWN_POND.ry);
      if (!inTownPond(Math.floor(tx), Math.floor(ty)) || !inTownPond(Math.floor(tx) + 1, Math.floor(ty))) continue;
      const r = this.scene.add.image(tx * TILE, ty * TILE, 'ripple', 0).setDepth(-7).setAlpha(0.9);
      this.scene.time.delayedCall(350, () => r.active && r.setFrame(1));
      this.scene.tweens.add({ targets: r, alpha: 0, scale: 1.6, delay: 300, duration: 900, onComplete: () => r.destroy() });
      return;
    }
  }

  // ---------- butterflies, birds, leaves, clouds ----------

  private butterflies() {
    const tints = [0xffffff, 0xf7d36b, 0xf2a3c0, 0xa9d6e5, 0xffb36b];
    const homes = this.map.flowers.filter((_, i) => i % 9 === 0).slice(0, 14);
    for (const f of homes) {
      const home = { x: f.x * TILE + 8, y: f.y * TILE + 4 };
      const sprite = this.scene.add.sprite(home.x, home.y, 'butterfly', 0).setTint(tints[Math.floor(Math.random() * tints.length)]).setDepth(home.y + 40);
      sprite.play({ key: 'butterfly-flap', startFrame: Math.floor(Math.random() * 2) });
      this.flies.push({ sprite, home, t: rand(0, 10), speed: rand(0.6, 1.1) });
    }
  }

  private bird() {
    const s = this.scene;
    const view = s.cameras.main.worldView;
    const fromLeft = Math.random() < 0.5;
    const y = view.y + rand(0.1, 0.7) * view.height;
    const x0 = fromLeft ? view.x - 20 : view.right + 20;
    const x1 = fromLeft ? view.right + 40 : view.x - 40;
    const flock = Math.random() < 0.4 ? 3 : 1;
    for (let i = 0; i < flock; i++) {
      const b = s.add.sprite(x0 - (fromLeft ? i * 9 : -i * 9), y + i * 5, 'bird', 0).setDepth(9003).setFlipX(!fromLeft);
      b.play('bird-flap');
      const shadow = s.add.ellipse(b.x, b.y + 40, 5, 2, 0x1d2a3a, 0.18).setDepth(-3);
      const duration = Math.abs(x1 - x0) * 28;
      s.tweens.add({ targets: [b, shadow], x: `+=${x1 - x0}`, duration, onComplete: () => (b.destroy(), shadow.destroy()) });
      s.tweens.add({ targets: b, y: b.y - 6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  private leaf() {
    const s = this.scene;
    const view = s.cameras.main.worldView;
    const trees = this.map.trees.filter((t) => view.contains(t.x * TILE + 8, t.y * TILE));
    if (!trees.length) return;
    const t = trees[Math.floor(Math.random() * trees.length)];
    const leaf = s.add
      .image(t.x * TILE + rand(0, 16), t.y * TILE - rand(4, 16), 'px')
      .setTint(Math.random() < 0.5 ? 0x8db15d : 0xc0d470)
      .setDepth(t.y * TILE + 30);
    s.tweens.add({ targets: leaf, y: leaf.y + rand(14, 22), x: leaf.x + rand(-10, 10), angle: 180, alpha: 0, duration: rand(1800, 2800), ease: 'Sine.easeIn', onComplete: () => leaf.destroy() });
  }

  private cloudShadows() {
    for (let i = 0; i < 5; i++) {
      const c = this.scene.add
        .image(rand(0, TOWN_W * TILE), rand(0, TOWN_H * TILE), 'cloud-shadow')
        .setScale(rand(1.4, 2.4), rand(1.2, 1.8))
        .setAlpha(0.1)
        .setDepth(8000);
      this.clouds.push(c);
    }
  }

  // ---------- townsfolk ----------

  private townsfolk(n: number) {
    const { nodes } = this.graph;
    for (let i = 0; i < n; i++) {
      const at = Math.floor(Math.random() * (nodes.length - 1));
      ensurePerson(this.scene.game, randomLook()).then((key) => {
        if (this.gone) return;
        const p = nodes[at];
        const sprite = this.scene.add.sprite(p.x, p.y, key, 0).setOrigin(0.5, 1).setScale(PERSON_SCALE).setDepth(p.y);
        this.walkers.push({ sprite, key, at, to: at, wait: rand(0, 4), dir: 'down' });
      });
    }
  }

  private walk(w: Walker, dt: number) {
    const { nodes, links } = this.graph;
    if (w.wait > 0) {
      w.wait -= dt;
      w.sprite.play(personAnim(w.key, 'idle', w.dir), true);
      if (w.wait <= 0) {
        // Rarely turn back the way you came.
        const next = links[w.at].filter((n) => n !== w.to || links[w.at].length === 1);
        w.to = next[Math.floor(Math.random() * next.length)] ?? w.at;
      }
      return;
    }
    const t = nodes[w.to];
    const dx = t.x - w.sprite.x;
    const dy = t.y - w.sprite.y;
    const d = Math.hypot(dx, dy);
    const step = 26 * dt;
    if (d <= step) {
      w.sprite.setPosition(t.x, t.y);
      w.at = w.to;
      w.wait = Math.random() < 0.35 ? rand(1.5, 5) : 0.01;
      return;
    }
    w.sprite.x += (dx / d) * step;
    w.sprite.y += (dy / d) * step;
    w.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    w.sprite.play(personAnim(w.key, 'walk', w.dir), true);
    w.sprite.setDepth(w.sprite.y);
  }

  // ---------- every frame ----------

  update(dt: number, night: boolean) {
    for (const w of this.walkers) this.walk(w, dt);

    for (const c of this.critters) {
      if (c.wait > 0) {
        c.wait -= dt;
        if (c.wait <= 0) {
          c.tx = (c.area.x + rand(0.3, c.area.w - 0.3)) * TILE;
          c.ty = (c.area.y + rand(0.5, c.area.h)) * TILE;
        }
        continue;
      }
      const dx = c.tx - c.sprite.x;
      const dy = c.ty - c.sprite.y;
      const d = Math.hypot(dx, dy);
      if (d < 1) {
        c.wait = rand(1, 5);
        c.sprite.play(`${c.kind}-idle`, true);
        continue;
      }
      c.sprite.x += (dx / d) * c.speed * dt;
      c.sprite.y += (dy / d) * c.speed * dt;
      if (Math.abs(dx) > 0.5) c.sprite.setFlipX(dx < 0);
      c.sprite.setDepth(c.sprite.y);
      c.sprite.play(`${c.kind}-walk`, true);
    }

    for (const d of this.ducks) {
      d.turn -= dt;
      if (d.turn < 0) {
        d.turn = rand(2, 6);
        d.vx = rand(-1, 1);
        d.vy = rand(-0.4, 0.4);
      }
      const nx = d.sprite.x + d.vx * 5 * dt;
      const ny = d.sprite.y + d.vy * 5 * dt;
      // Stay a little way off the shore.
      const ok = [-6, 6].every((ox) => inTownPond(Math.floor((nx + ox) / TILE), Math.floor((ny + 3) / TILE)));
      if (ok) d.sprite.setPosition(nx, ny);
      else {
        d.vx = -d.vx;
        d.vy = -d.vy;
      }
      if (Math.abs(d.vx) > 0.1) d.sprite.setFlipX(d.vx < 0);
    }

    // Butterflies by day: loops around their flower. At night they rest.
    for (const f of this.flies) {
      f.t += dt * f.speed;
      f.sprite.setVisible(!night);
      f.sprite.setPosition(f.home.x + Math.sin(f.t * 1.3) * 14 + Math.sin(f.t * 3.1) * 3, f.home.y + Math.cos(f.t * 0.9) * 8 - Math.abs(Math.sin(f.t * 2.2)) * 6);
    }

    for (const c of this.clouds) {
      c.x += 6 * dt;
      c.y += 1.5 * dt;
      if (c.x - 150 > TOWN_W * TILE) c.setPosition(-150, rand(0, TOWN_H * TILE));
      c.setVisible(!night);
    }

    this.rippleTimer -= dt;
    if (this.rippleTimer < 0) {
      this.rippleTimer = rand(1.5, 4);
      this.ripple();
    }
    this.birdTimer -= dt;
    if (this.birdTimer < 0) {
      this.birdTimer = rand(8, 18);
      if (!night) this.bird();
    }
    this.leafTimer -= dt;
    if (this.leafTimer < 0) {
      this.leafTimer = rand(0.6, 1.6);
      this.leaf();
    }
  }
}
