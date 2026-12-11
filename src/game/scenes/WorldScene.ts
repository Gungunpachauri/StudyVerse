import Phaser from 'phaser';
import { bus, isUiBlocking, stick, whereAmI } from '../events';
import { gameStore } from '../../store/store';
import { levelFromXp } from '../../logic/rewards';
import { skyPhase, SKY_TINT, type SkyPhase } from '../sky';
import { ensurePerson, personAnim, personKey, seatAnim } from '../art/people';
import { DEFAULT_LOOK, isSeatPose, PERSON, type Look, type SeatPose } from '../../logic/people';
import { roomItemSize, type RoomItem } from '../art/generate';
import { SEATS, sitDepth } from '../world/furniture';
import { Bubble } from '../world/bubble';
import { myLook, partnerLook, publishPose, together, type SceneName } from '../../net/together';

/** The warm wall colour around rooms (matches the 'backdrop' texture). */
const ROOM_BACKDROP = '#3d2415';

export interface Interactable {
  x: number;
  y: number;
  r: number;
  label: string;
  act(): void;
  /** Return false to hide it for now. */
  when?(): boolean;
}

type Dir = 'down' | 'left' | 'right' | 'up';
const SPEED = 76;

/** Shared behaviour of every walkable place: player, Pip, interactions, tap-to-move, camera and sky. */
export abstract class WorldScene extends Phaser.Scene {
  protected player!: Phaser.Physics.Arcade.Sprite;
  protected pip!: Phaser.GameObjects.Sprite;
  protected interactables: Interactable[] = [];
  protected dir: Dir = 'down';
  protected sitting = false;
  /** While true the player stays put and taps and keys go to the scene instead (decorating). */
  protected frozen = false;
  /** How the player sits while sitting (the desk and benches use 'desk'). */
  protected seatPose: SeatPose = 'desk';
  /** While on a piece of furniture: where to stand up to, and the depth to draw at. */
  private furnSeat: { standX: number; standY: number; depth: number } | null = null;
  protected pipAway = false;
  protected phase: SkyPhase = 'day';
  protected glows: Phaser.GameObjects.Image[] = [];

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private target: Phaser.Math.Vector2 | null = null;
  private trail: { x: number; y: number }[] = [];
  private lastPrompt = '';
  private skyOverlay!: Phaser.GameObjects.Rectangle;
  private cleanups: (() => void)[] = [];
  /** Texture keys of the two characters currently drawn. */
  private myKey = '';
  private partnerKey = '';
  private partner!: Phaser.GameObjects.Sprite;
  private partnerTag!: Phaser.GameObjects.Text;
  private myBubble!: Bubble;
  private partnerBubble!: Bubble;

  protected setupWorld(worldW: number, worldH: number, spawnX: number, spawnY: number, dir: Dir) {
    this.dir = dir;
    this.physics.world.setBounds(0, 0, worldW, worldH);

    this.myKey = this.readyKey(myLook());
    this.player = this.physics.add.sprite(spawnX, spawnY, this.myKey, 0).setOrigin(0.5, 1);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(8, 5).setOffset((PERSON.w - 8) / 2, PERSON.h - 7);
    this.player.setCollideWorldBounds(true);
    this.player.play(personAnim(this.myKey, 'idle', dir));
    this.setupPartner();
    // Chat: a bubble over whoever just said something.
    this.myBubble = new Bubble(this);
    this.partnerBubble = new Bubble(this);
    this.cleanups.push(
      together.subscribe((s, prev) => {
        if (s.mySay && s.mySay !== prev.mySay) this.myBubble.say(s.mySay.text);
        const said = s.partner?.say;
        if (said && said.at !== prev.partner?.say?.at) this.partnerBubble.say(said.text);
      }),
    );

    this.pip = this.add.sprite(spawnX - (dir === 'up' ? 0 : 14), spawnY + (dir === 'up' ? 10 : 0), 'pip', 0).setOrigin(0.5, 1);
    this.trail = [];

    const cam = this.cameras.main;
    cam.setRoundPixels(true);
    cam.setBackgroundColor(this.fixedCamera() ? ROOM_BACKDROP : '#3f8fb3');
    if (this.fixedCamera()) {
      // The wall the room sits in, so it reads as a room in a house rather than a picture on a background.
      const pad = 2000;
      this.add.tileSprite(-pad, -pad, worldW + pad * 2, worldH + pad * 2, 'backdrop').setOrigin(0).setDepth(-100000);
      this.add.rectangle(worldW / 2, worldH / 2 + 3, worldW + 6, worldH + 6, 0x24140a, 0.55).setDepth(-99999);
    }
    if (!this.fixedCamera()) {
      cam.setBounds(0, 0, worldW, worldH);
      cam.startFollow(this.player, true, 0.2, 0.2);
    }
    if (this.fixedCamera()) cam.fadeIn(250, 42, 26, 16);
    else cam.fadeIn(250, 23, 56, 71);
    this.refitCamera(worldW, worldH);
    // Starting or ending a session changes the bars on screen.
    this.cleanups.push(gameStore.subscribe((s, prev) => !!s.active !== !!prev.active && this.refitCamera(worldW, worldH)));
    const onResize = () => this.fitZoom(worldW, worldH);
    this.scale.on('resize', onResize);
    this.cleanups.push(() => this.scale.off('resize', onResize));

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,E,SPACE,ENTER', false) as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown', this.onKey, this);
    this.cleanups.push(() => kb.off('keydown', this.onKey, this));

    this.input.on('pointerdown', this.onPointer, this);
    this.cleanups.push(bus.on('act', () => this.tryInteract()));

    // Day and night: a full-screen tint multiplied over the world, and additive glows for lights.
    this.skyOverlay = this.add.rectangle(0, 0, 8000, 8000, 0xffffff).setScrollFactor(0).setDepth(9000).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.applySky();
    this.cleanups.push(gameStore.subscribe((s, prev) => s.settings.sky !== prev.settings.sky && this.applySky()));
    this.setupStudyLight();
    this.time.addEvent({ delay: 60000, loop: true, callback: () => this.applySky() });

    this.events.once('shutdown', () => {
      this.cleanups.forEach((fn) => fn());
      this.cleanups = [];
      this.input.off('pointerdown', this.onPointer, this);
      bus.emit('prompt', '');
    });
  }

  protected onCleanup(fn: () => void) {
    this.cleanups.push(fn);
  }

  private sceneName(): SceneName {
    return this.scene.key === 'Library' ? 'library' : this.scene.key === 'House' ? 'house' : 'island';
  }

  /** A texture that is ready now: the look itself once loaded, otherwise a preloaded default. */
  private readyKey(l: Look): string {
    const key = personKey(l);
    return this.textures.exists(key) ? key : personKey(DEFAULT_LOOK.one);
  }

  /** Load any look not loaded yet, then swap the sprites over to the chosen looks. */
  private refreshLooks() {
    const swap = (look: Look, apply: (key: string) => void) =>
      ensurePerson(this.game, look)
        .then((key) => this.sys.isActive() && apply(key))
        .catch((e) => console.warn('[studyverse] character', e));
    swap(myLook(), (key) => {
      if (key !== personKey(myLook()) || key === this.myKey) return;
      this.myKey = key;
      this.player.setTexture(key, this.sitting ? PERSON.sit : 0);
      if (this.furnSeat) this.player.play(seatAnim(key, this.seatPose));
      else if (!this.sitting) this.player.play(personAnim(key, 'idle', this.dir));
    });
    swap(partnerLook(), (key) => {
      if (key !== personKey(partnerLook())) return;
      this.partnerKey = key;
      this.partner.setTexture(key, 0);
    });
  }

  /** The partner's character: shown only while they are online and in the same place. */
  private setupPartner() {
    this.partnerKey = this.readyKey(partnerLook());
    this.partner = this.add.sprite(0, 0, this.partnerKey, 0).setOrigin(0.5, 1).setVisible(false);
    this.partnerTag = this.add
      .text(0, 0, '', { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '8px', color: '#ffffff', stroke: '#5c4e92', strokeThickness: 2 })
      .setOrigin(0.5, 1)
      .setResolution(4)
      .setDepth(8500)
      .setVisible(false);
    let placed = false;
    this.cleanups.push(
      together.subscribe((s, prev) => {
        if (s.seat !== prev.seat || s.partner?.look !== prev.partner?.look || s.partner?.uid !== prev.partner?.uid) this.refreshLooks();
        const p = s.partner;
        if (p?.online && !prev.partner?.online) {
          bus.emit('toast', `${p.name.split(' ')[0]} is here!`);
          placed = false;
        }
        if (!p?.online) placed = false;
        this.partnerTag.setText(p ? p.name.split(' ')[0] : '');
        // Jump straight to the first known position instead of sliding across the map.
        if (p?.online && p.pose && !placed) {
          this.partner.setPosition(p.pose.x, p.pose.y);
          placed = true;
        }
      }),
      gameStore.subscribe((s, prev) => s.look !== prev.look && this.refreshLooks()),
    );
    this.refreshLooks();
  }

  private updatePartner(dt: number) {
    const p = together.getState().partner;
    const pose = p?.online ? p.pose : null;
    const here = !!pose && pose.scene === this.sceneName();
    this.partner.setVisible(here);
    this.partnerTag.setVisible(here);
    if (!pose || !here) return;
    const dx = pose.x - this.partner.x;
    const dy = pose.y - this.partner.y;
    const d = Math.hypot(dx, dy);
    if (d > 80) this.partner.setPosition(pose.x, pose.y);
    else if (d > 0.5) {
      const step = Math.min(d, SPEED * 1.5 * dt);
      this.partner.x += (dx / d) * step;
      this.partner.y += (dy / d) * step;
    }
    if (pose.sitting) this.partner.play(seatAnim(this.partnerKey, isSeatPose(pose.seat) ? pose.seat : 'desk'), true);
    else this.partner.play(personAnim(this.partnerKey, pose.moving || d > 2 ? 'walk' : 'idle', pose.dir), true);
    this.partner.setDepth(pose.sitting && typeof pose.z === 'number' ? pose.z : this.partner.y);
    this.partnerTag.setPosition(this.partner.x, this.partner.y - (pose.sitting && pose.seat === 'lie' ? 18 : PERSON.h));
  }

  private fitZoom(worldW: number, worldH: number) {
    const { width, height } = this.scale;
    const cam = this.cameras.main;
    if (!this.fixedCamera()) {
      cam.setZoom(Phaser.Math.Clamp(Math.floor(Math.min(width / 300, height / 190)), 2, 4));
      return;
    }
    // Rooms are shown whole, like a diorama, centred in the space between the bars at the top and the bottom,
    // with the warm wall (the backdrop) around them. Zoom goes in half steps so pixels stay even. Only when the
    // whole room would be tiny (a phone held upright with the house) does the camera come in to 2x and follow you
    // along the side that does not fit.
    const { top, bottom } = this.insets();
    const free = Math.max(100, height - top - bottom);
    const fit = Math.min((width - 24) / worldW, (free - 24) / worldH);
    const whole = Math.floor(fit * 2) / 2;
    const z = this.wholeRoom() || whole >= 1.5 ? Phaser.Math.Clamp(whole, 1, 6) : 2;
    cam.setZoom(z);
    this.roomView = { worldW, worldH, top, bottom, z };
    this.followRoom();
  }

  /** Hook: show the whole room at once (the house while decorating). */
  protected wholeRoom(): boolean {
    return false;
  }
  /** While a room is bigger than the screen: keep the player in view, never showing past the room's edges. */
  private roomView: { worldW: number; worldH: number; top: number; bottom: number; z: number } | null = null;
  private followRoom() {
    const v = this.roomView;
    if (!v) return;
    const { width, height } = this.scale;
    const viewW = width / v.z;
    const viewH = (height - v.top - v.bottom) / v.z;
    const pick = (p: number, world: number, view: number) => (world <= view ? world / 2 : Phaser.Math.Clamp(p, view / 2, world - view / 2));
    const x = pick(this.player.x, v.worldW, viewW);
    const y = pick(this.player.y - 12, v.worldH, viewH);
    // The visible area sits between the bars, so its middle is off the camera's middle.
    this.cameras.main.centerOn(x, y - (v.top - v.bottom) / (2 * v.z));
  }

  /** Screen pixels covered by React overlays along the top (the top bar) and the bottom (the timer card on phones). */
  private insets(): { top: number; bottom: number } {
    const rect = this.game.canvas.getBoundingClientRect();
    let top = 0;
    let bottom = 0;
    for (const sel of ['.focus-card', '.hud', '.tools']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height) continue;
      if (r.top < rect.top + rect.height / 3) top = Math.max(top, r.bottom + 6 - rect.top);
      else if (r.bottom > rect.bottom - rect.height / 3) bottom = Math.max(bottom, rect.bottom - r.top + 6);
    }
    return { top, bottom };
  }
  /** Rooms that fit on screen use a fixed, centred camera. */
  protected fixedCamera(): boolean {
    return false;
  }

  /** Refit now and again once React has drawn or removed its overlays. */
  protected refitCamera(worldW: number, worldH: number) {
    this.fitZoom(worldW, worldH);
    this.time.delayedCall(60, () => this.fitZoom(worldW, worldH));
    this.time.delayedCall(350, () => this.fitZoom(worldW, worldH));
  }

  protected applySky() {
    this.phase = skyPhase(gameStore.getState().settings.sky);
    this.skyOverlay.setFillStyle(this.indoorTint() ?? SKY_TINT[this.phase]);
    const lit = this.phase !== 'day' || this.indoorTint() !== null;
    this.glows.forEach((l) => l.setVisible(lit));
    this.onSky(this.phase);
  }

  /** Indoors scenes return a warm tint; outdoors return null to follow the sky. */
  protected indoorTint(): number | null {
    return null;
  }

  protected onSky(_phase: SkyPhase) {}

  /**
   * While a session runs, the room fades to evening except for a pool of light around you (at the desk).
   * The room's lamps and candles still glow on top. Rooms only.
   */
  private studyDim?: Phaser.GameObjects.Image;
  private studyGlow?: Phaser.GameObjects.Image;
  private setupStudyLight() {
    if (!this.fixedCamera()) return;
    this.studyDim = this.add.image(0, 0, 'dimmer').setScale(4).setDepth(8550).setBlendMode(Phaser.BlendModes.MULTIPLY).setAlpha(0);
    this.studyGlow = this.add.image(0, 0, 'glow').setDisplaySize(90, 90).setDepth(9001).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    const show = (on: boolean, instant = false) => {
      this.tweens.killTweensOf([this.studyDim!, this.studyGlow!]);
      if (instant) {
        this.studyDim!.setAlpha(on ? 1 : 0);
        this.studyGlow!.setAlpha(on ? 0.3 : 0);
        return;
      }
      this.tweens.add({ targets: this.studyDim, alpha: on ? 1 : 0, duration: 1200, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: this.studyGlow, alpha: on ? 0.3 : 0, duration: 1200, ease: 'Sine.easeInOut' });
    };
    show(!!gameStore.getState().active, true);
    this.cleanups.push(gameStore.subscribe((s, prev) => !!s.active !== !!prev.active && show(!!s.active)));
  }
  private followStudyLight() {
    if (!this.studyDim || this.studyDim.alpha === 0) return;
    const x = Math.round(this.player.x);
    const y = Math.round(this.player.y - 14);
    this.studyDim.setPosition(x, y);
    this.studyGlow!.setPosition(x, y);
  }

  protected addLight(x: number, y: number, size: number, alpha = 0.55) {
    const img = this.add.image(x, y, 'glow').setDisplaySize(size, size).setBlendMode(Phaser.BlendModes.ADD).setDepth(9001).setAlpha(alpha);
    this.glows.push(img);
    this.tweens.add({ targets: img, alpha: alpha * 0.8, duration: 900 + Math.random() * 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return img;
  }

  private onKey(e: KeyboardEvent) {
    if (isUiBlocking() || this.frozen) return;
    if (e.key === 'e' || e.key === 'E' || e.key === ' ' || e.key === 'Enter') this.tryInteract();
  }

  private onPointer(pointer: Phaser.Input.Pointer) {
    if (isUiBlocking() || this.frozen) return;
    if (this.sitting) {
      this.standUp();
      return;
    }
    const wx = pointer.worldX;
    const wy = pointer.worldY;
    for (const it of this.active()) {
      if (Phaser.Math.Distance.Between(it.x, it.y, wx, wy) < 14 && Phaser.Math.Distance.Between(it.x, it.y, this.player.x, this.player.y) < 44) {
        it.act();
        return;
      }
    }
    this.target = new Phaser.Math.Vector2(wx, wy + 4);
  }

  private active() {
    return this.interactables.filter((i) => !i.when || i.when());
  }

  protected nearest(): Interactable | null {
    let best: Interactable | null = null;
    let bestD = Infinity;
    for (const it of this.active()) {
      const d = Phaser.Math.Distance.Between(it.x, it.y, this.player.x, this.player.y);
      if (d < it.r && d < bestD) {
        best = it;
        bestD = d;
      }
    }
    return best;
  }

  protected tryInteract() {
    if (this.sitting) {
      this.standUp();
      return;
    }
    this.nearest()?.act();
  }

  protected pipTier() {
    const lv = levelFromXp(gameStore.getState().xp);
    return lv >= 3 ? 2 : lv >= 2 ? 1 : 0;
  }

  protected hearts(x: number, y: number, tint = 0xff6b8a, count = 5) {
    for (let i = 0; i < count; i++) {
      const h = this.add.image(x + Phaser.Math.Between(-6, 6), y, 'heart').setTint(tint).setDepth(8000);
      this.tweens.add({ targets: h, y: y - 18 - Math.random() * 10, x: h.x + Phaser.Math.Between(-6, 6), alpha: 0, duration: 1100 + Math.random() * 300, onComplete: () => h.destroy() });
    }
  }

  protected sparkle(x: number, y: number, tint: number, rise = 14) {
    const p = this.add.image(x, y, 'px').setTint(tint).setDepth(8000).setScale(0.5 + Math.random() * 0.5);
    this.tweens.add({ targets: p, y: y - rise - Math.random() * 10, alpha: 0, duration: 900 + Math.random() * 700, onComplete: () => p.destroy() });
  }

  protected petPip() {
    if (this.pipAway) return;
    this.hearts(this.pip.x, this.pip.y - 14);
    const s = gameStore.getState();
    const total = s.sessions.reduce((a, x) => a + x.minutes, 0);
    const lines = total
      ? [`Pip: "We've focused ${total} minutes together!"`, 'Pip wiggles happily.', `Pip is level ${levelFromXp(s.xp)}.`]
      : ['Pip wants to study with you. The desk is in the library.', 'Pip nuzzles your hand.'];
    bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);
  }

  update(_time: number, delta: number) {
    const dt = Math.min(0.05, delta / 1000);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    let vx = 0;
    let vy = 0;

    if (this.sitting && !isUiBlocking()) {
      const k = this.keys;
      if ([k.LEFT, k.RIGHT, k.UP, k.DOWN, k.A, k.D, k.W, k.S].some((key) => key.isDown) || Math.hypot(stick.x, stick.y) > 0.4) this.standUp();
    }
    if (!this.sitting && !this.frozen && !isUiBlocking()) {
      const k = this.keys;
      if (k.LEFT.isDown || k.A.isDown) vx -= 1;
      if (k.RIGHT.isDown || k.D.isDown) vx += 1;
      if (k.UP.isDown || k.W.isDown) vy -= 1;
      if (k.DOWN.isDown || k.S.isDown) vy += 1;
      if (!vx && !vy && Math.hypot(stick.x, stick.y) > 0.2) {
        vx = stick.x;
        vy = stick.y;
      }
      if (vx || vy) this.target = null;
      else if (this.target) {
        const dx = this.target.x - this.player.x;
        const dy = this.target.y - this.player.y;
        if (Math.hypot(dx, dy) < 2) this.target = null;
        else {
          vx = dx;
          vy = dy;
        }
      }
    }

    const len = Math.hypot(vx, vy);
    if (len > 0) {
      vx /= len;
      vy /= len;
      body.setVelocity(vx * SPEED, vy * SPEED);
      const dir: Dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : vy > 0 ? 'down' : 'up';
      this.dir = dir;
      this.player.play(personAnim(this.myKey, 'walk', dir), true);
      this.assistDoor(vx, vy, dt);
      // Stop tap-to-move when walking into something.
      if (this.target && (body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down) && body.speed < 5) this.target = null;
    } else {
      body.setVelocity(0, 0);
      if (!this.sitting) this.player.play(personAnim(this.myKey, 'idle', this.dir), true);
    }
    whereAmI.scene = this.sceneName();
    whereAmI.x = this.player.x;
    whereAmI.y = this.player.y;
    publishPose({
      scene: this.sceneName(),
      x: this.player.x,
      y: this.player.y,
      dir: this.dir,
      moving: len > 0,
      sitting: this.sitting,
      seat: this.sitting ? this.seatPose : null,
      z: this.furnSeat ? this.furnSeat.depth : null,
    });
    this.updatePartner(dt);
    this.followRoom();
    this.followStudyLight();
    const lying = this.sitting && this.seatPose === 'lie';
    this.myBubble.follow(this.player.x, this.player.y - (lying ? 18 : PERSON.h), true);
    const pp = together.getState().partner?.pose;
    this.partnerBubble.follow(this.partner.x, this.partnerTag.y - 9, this.partner.visible && !!pp);

    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - this.player.x, last.y - this.player.y) > 2) {
      this.trail.push({ x: this.player.x, y: this.player.y });
      if (this.trail.length > 60) this.trail.shift();
    }

    this.updatePip(dt);
    if (!this.sitting) this.seatPose = 'desk';
    this.player.setDepth(this.furnSeat ? this.furnSeat.depth : this.player.y);
    this.pip.setDepth(this.pip.y);

    const near = this.sitting || this.frozen ? null : this.nearest();
    const prompt = near ? near.label : '';
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      bus.emit('prompt', prompt);
    }
    this.tick(dt);
  }

  /** Called when the player presses a key or taps while sitting. Stands up from furniture; scenes with their own seats (benches) add theirs. */
  protected standUp() {
    this.leaveSeat();
  }

  /** Whether the partner is sitting (or lying) at this spot in this scene right now. */
  protected partnerAt(x: number, y: number): boolean {
    const p = together.getState().partner;
    const pose = p?.online ? p.pose : null;
    return !!pose?.sitting && pose.scene === this.sceneName() && Math.abs(pose.x - x) < 6 && Math.abs(pose.y - y) < 6;
  }

  /** Sit (or lie) on furniture with the feet at (x, y), drawn at depth; standing up returns to (standX, standY). */
  protected sitOn(x: number, y: number, pose: SeatPose, depth: number, standX: number, standY: number) {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.enable = false;
    this.target = null;
    this.sitting = true;
    this.seatPose = pose;
    this.furnSeat = { standX, standY, depth };
    this.player.setPosition(x, y).play(seatAnim(this.myKey, pose));
    this.dir = 'down';
    this.resetTrail();
  }

  protected leaveSeat() {
    const s = this.furnSeat;
    if (!s) return;
    this.furnSeat = null;
    this.sitting = false;
    this.seatPose = 'desk';
    (this.player.body as Phaser.Physics.Arcade.Body).enable = true;
    this.player.setPosition(s.standX, s.standY);
    this.player.play(personAnim(this.myKey, 'idle', 'down'));
    this.dir = 'down';
  }

  /** Interactions for every seat among these pieces: sit on a free spot, or lie in bed. */
  protected seatsFor(pieces: { item: RoomItem; x: number; y: number }[]): Interactable[] {
    const out: Interactable[] = [];
    for (const p of pieces) {
      const seat = SEATS[p.item];
      if (!seat) continue;
      const { w, h } = roomItemSize(p.item);
      const bottom = p.y + h;
      const stand = seat.from ? { x: p.x + seat.from.dx, y: p.y + seat.from.dy } : { x: p.x + w / 2, y: bottom + 9 };
      out.push({
        x: stand.x,
        y: seat.from ? stand.y : bottom + 4,
        r: Math.max(18, w / 2 + 6),
        label: seat.label,
        act: () => {
          const spot = seat.spots.map((s) => ({ x: p.x + s.dx, y: p.y + s.dy })).find((s) => !this.partnerAt(s.x, s.y));
          if (!spot) {
            bus.emit('toast', 'No room left there.');
            return;
          }
          // Lying people go between the bed and its duvet; sitters just in front of their seat.
          this.sitOn(spot.x, spot.y, seat.pose, sitDepth(p.item, bottom), stand.x, stand.y);
          this.onSeated(seat.pose);
        },
      });
    }
    return out;
  }

  /** Hook: the player just sat down or lay down. */
  protected onSeated(_pose: SeatPose) {}

  /** Per-frame hook for subclasses. */
  protected tick(_dt: number) {}

  /** Gently centres the player on a doorway they are walking into. */
  protected assistDoor(_vx: number, _vy: number, _dt: number) {}

  protected followTrail(obj: Phaser.GameObjects.Sprite, lag: number, speed: number, dt: number): boolean {
    const tg = this.trail.length > lag ? this.trail[this.trail.length - lag] : null;
    if (!tg) return false;
    const dx = tg.x - obj.x;
    const dy = tg.y - obj.y;
    const d = Math.hypot(dx, dy);
    if (d <= 2) return false;
    const m = Math.min(d, speed * dt);
    obj.x += (dx / d) * m;
    obj.y += (dy / d) * m;
    if (Math.abs(dx) > 0.4) obj.setFlipX(dx < 0);
    return true;
  }

  private updatePip(dt: number) {
    this.pip.setVisible(!this.pipAway);
    const tier = this.pipTier();
    if (this.sitting) {
      this.pip.play(`pip-sit-${tier}`, true);
      return;
    }
    const moving = this.followTrail(this.pip, 12, 84, dt);
    this.pip.play(moving ? `pip-walk-${tier}` : `pip-idle-${tier}`, true);
  }

  protected resetTrail() {
    this.trail = [];
  }
}
