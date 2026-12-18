import Phaser from 'phaser';
import { friends } from '../../net/friends';
import { hint } from '../hints';
import { bus, hearing, pendingWalk, isTitleUp, isUiBlocking, stick, whereAmI } from '../events';
import { gameStore, subjectById } from '../../store/store';
import { setStudyPlace, type StudyPlace } from '../studyPlace';
import { levelFromXp } from '../../logic/rewards';
import { skyPhase, SKY_TINT, type SkyPhase } from '../sky';
import { ensurePerson, PERSON_K, PERSON_SCALE, personAnim, personKey, seatAnim } from '../art/people';
import { DEFAULT_LOOK, isSeatPose, PERSON, type Look, type SeatPose } from '../../logic/people';
import { roomItemSize, type RoomItem } from '../art/generate';
import { SEATS, sitDepth } from '../world/furniture';
import { Bubble, emoteOf } from '../world/bubble';
import { myLook, publishPose, together, type SceneName } from '../../net/together';
import { peers, someoneSittingAt, type Peer } from '../../net/peers';
import { publishHere, setPlace } from '../../net/townLive';
import { townsEnabled } from '../../net/town';
import { breakTime } from '../../store/breakTime';
import { activeMinutes } from '../../logic/time';
import { TIME_SCALE } from '../../config';
import { tagLook } from '../world/tags';

/** Someone else drawn in this place: their character, name tag and chat bubble. */
interface PeerView {
  sprite: Phaser.GameObjects.Sprite;
  tag: Phaser.GameObjects.Text;
  bubble: Bubble;
  key: string;
  /** The look being loaded, so it is asked for once. */
  wanted: string;
  lastSay: number;
  placed: boolean;
}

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
  /** A seat you can study at: starting a session nearby sits you here. */
  seat?: boolean;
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
  /** Studying right here (any seat but the library's desks, which LibraryScene runs itself). */
  protected studying = false;
  private studyMote = 0;
  private lockToastAt = 0;
  protected pipAway = false;
  protected phase: SkyPhase = 'day';
  protected glows: Phaser.GameObjects.Image[] = [];

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private target: Phaser.Math.Vector2 | null = null;
  private trail: { x: number; y: number }[] = [];
  private lastPrompt = '';
  private skyOverlay!: Phaser.GameObjects.Rectangle;
  protected cleanups: (() => void)[] = [];
  /** Texture keys of the two characters currently drawn. */
  protected myKey = '';
  private views = new Map<string, PeerView>();
  private myBubble!: Bubble;
  private myTag!: Phaser.GameObjects.Text;
  private cup?: Phaser.GameObjects.Container;
  private tagTimer = 0;

  protected setupWorld(worldW: number, worldH: number, spawnX: number, spawnY: number, dir: Dir) {
    this.dir = dir;
    // Phaser reuses a scene object when it starts again, so state from the last visit is still here: a fade out
    // froze the player, or they left while sitting or rowing. Start every visit free to walk.
    this.frozen = false;
    this.built = false;
    this.sitting = false;
    this.furnSeat = null;
    this.target = null;
    this.physics.world.setBounds(0, 0, worldW, worldH);

    this.myKey = this.readyKey(myLook());
    this.player = this.physics.add.sprite(spawnX, spawnY, this.myKey, 0).setOrigin(0.5, 1).setScale(PERSON_SCALE);
    // The body is in texture pixels (scaled with the sprite): 8x5 world pixels at the feet either way.
    const K = PERSON_K;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(8 * K, 5 * K).setOffset(((PERSON.w - 8) / 2) * K, (PERSON.h - 7) * K);
    this.player.setCollideWorldBounds(true);
    this.player.play(personAnim(this.myKey, 'idle', dir));
    this.setupPeers();
    // Chat: a bubble over my head when I say something (the others' bubbles are in their views).
    this.myBubble = new Bubble(this);
    hearing.hears = (uid) => {
      const p = peers.getState().list.find((x) => x.uid === uid);
      return !p || this.hears(p);
    };
    this.myTag = this.add.text(0, 0, '', {}).setOrigin(0.5, 1).setResolution(4).setDepth(8500);
    this.tagTimer = 0;
    this.cleanups.push(
      together.subscribe((s, prev) => {
        if (s.mySay && s.mySay !== prev.mySay) this.myBubble.say(s.mySay.text);
      }),
    );
    // Towns: entering a scene is entering its place.
    if (townsEnabled) setPlace(this.placeName());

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
    this.cam = { x: spawnX, y: spawnY - 12, leadX: 0, leadY: 0, lookX: 0, lookY: 0, snap: true };
    if (this.fixedCamera()) cam.fadeIn(250, 42, 26, 16);
    else cam.fadeIn(250, 23, 56, 71);
    this.refitCamera(worldW, worldH);
    // Starting or ending a session changes the bars on screen.
    this.cleanups.push(gameStore.subscribe((s, prev) => !!s.active !== !!prev.active && this.refitCamera(worldW, worldH)));
    // Every session remembers where it happened (the library card and the journal read it).
    this.cleanups.push(gameStore.subscribe((s, prev) => s.active && !prev.active && gameStore.getState().tagActive({ place: this.sceneName() })));
    const onResize = () => this.fitZoom(worldW, worldH);
    this.scale.on('resize', onResize);
    this.cleanups.push(() => this.scale.off('resize', onResize));

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,E,SPACE,ENTER', false) as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown', this.onKey, this);
    this.cleanups.push(() => kb.off('keydown', this.onKey, this));

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    // The mouse wheel zooms in and out a step at a time.
    const onWheel = (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      if (isUiBlocking() || this.frozen) return;
      this.zoomBias = Phaser.Math.Clamp(this.zoomBias + (dy > 0 ? -1 : 1), this.fixedCamera() ? 0 : -1, 3);
      this.fitZoom(worldW, worldH);
    };
    this.input.on('wheel', onWheel);
    this.cleanups.push(() => this.input.off('wheel', onWheel));
    this.cleanups.push(bus.on('act', () => this.tryInteract()));
    this.cleanups.push(bus.on('go-home', () => this.goHome()));

    // Day and night: a full-screen tint multiplied over the world, and additive glows for lights.
    this.skyOverlay = this.add.rectangle(0, 0, 8000, 8000, 0xffffff).setScrollFactor(0).setDepth(9000).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.applySky();
    this.cleanups.push(gameStore.subscribe((s, prev) => s.settings.sky !== prev.settings.sky && this.applySky()));
    // The town map's "Walk there" from inside a building: step out of the door, then the town walks you over.
    if (townsEnabled && this.scene.key !== 'Town')
      this.cleanups.push(
        bus.on('walk-to', (d) => {
          if (gameStore.getState().active) return bus.emit('toast', 'Finish or end your session first, then head out.');
          pendingWalk.to = d;
          const from = this.sceneName();
          this.frozen = true;
          this.cameras.main.fadeOut(220, 40, 30, 50);
          this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Town', { from: from === 'island' ? undefined : from }));
        }),
      );
    this.setupStudyLight();
    this.time.addEvent({ delay: 60000, loop: true, callback: () => this.applySky() });

    this.events.once('shutdown', () => {
      this.cleanups.forEach((fn) => fn());
      this.cleanups = [];
      this.input.off('pointerdown', this.onPointerDown, this);
      this.input.off('pointermove', this.onPointerMove, this);
      this.input.off('pointerup', this.onPointerUp, this);
      bus.emit('prompt', '');
    });
  }

  protected onCleanup(fn: () => void) {
    this.cleanups.push(fn);
  }

  protected sceneName(): SceneName {
    const k = this.scene.key;
    return k === 'Library' ? 'library' : k === 'House' ? 'house' : k === 'Cafe' ? 'cafe' : k === 'Hub' ? 'hub' : k === 'Garden' ? 'garden' : 'island';
  }

  /** The town place this scene is (towns only): street, library, cafe, or a house. */
  protected placeName(): string {
    const n = this.sceneName();
    return n === 'island' ? 'street' : n;
  }

  /** A texture that is ready now: the look itself once loaded, otherwise a preloaded default. */
  private readyKey(l: Look): string {
    const key = personKey(l);
    return this.textures.exists(key) ? key : personKey(DEFAULT_LOOK.one);
  }

  /** Load my look if it is not loaded yet, then swap my sprite over to it. */
  private refreshMyLook() {
    ensurePerson(this.game, myLook())
      .then((key) => {
        if (!this.sys.isActive() || key !== personKey(myLook()) || key === this.myKey) return;
        this.myKey = key;
        this.player.setTexture(key, 0);
        if (this.sitting) this.player.play(seatAnim(key, this.seatPose));
        else this.player.play(personAnim(key, 'idle', this.dir));
      })
      .catch((e) => console.warn('[studyverse] character', e));
  }

  /** The other people here: the partner on the island, everyone in the same place in a town. */
  private setupPeers() {
    this.views = new Map();
    this.cleanups.push(
      together.subscribe((s, prev) => {
        if (s.seat !== prev.seat) this.refreshMyLook();
        const p = s.partner;
        if (!townsEnabled && p?.online && !prev.partner?.online) bus.emit('toast', `${p.name.split(' ')[0]} is here!`);
      }),
      gameStore.subscribe((s, prev) => s.look !== prev.look && this.refreshMyLook()),
      () => {
        this.views.forEach((v) => this.dropView(v));
        this.views.clear();
      },
    );
    this.refreshMyLook();
  }

  /** What others see of me: when my session ends and its subject, or when my break ends. */
  private statusForPose(): { focus: number | null; subj: string | null; brk: number | null } {
    const g = gameStore.getState();
    const a = g.active;
    if (a && a.pausedAt === null) {
      const left = (a.plannedMin - activeMinutes(a, Date.now(), TIME_SCALE)) * (60000 / TIME_SCALE);
      return { focus: Math.round(Date.now() + left), subj: subjectById(g.subjects, a.subjectId)?.name.slice(0, 24) ?? null, brk: null };
    }
    const b = breakTime.getState().endsAt;
    return { focus: null, subj: null, brk: b && b > Date.now() ? b : null };
  }

  /** What a peer's name tag shows (a place can fold table-mates into one table tag). */
  protected peerTagStatus(p: Peer): { focus?: number | null; brk?: number | null } {
    return p.pose ?? {};
  }

  /** What my own name tag shows. */
  protected myTagStatus(st: { focus: number | null; brk: number | null }): { focus?: number | null; brk?: number | null } {
    return st;
  }

  /** Whether their name tag is hidden from me here (the Islet: others see it's taken, not who). */
  protected peerAnonymous(_p: Peer): boolean {
    return false;
  }

  /** Whether their chat bubble reaches me here (the library whispers). Emotes always do. */
  protected hears(_p: Peer): boolean {
    return true;
  }

  private makeView(p: Peer): PeerView {
    const key = this.readyKey(p.look);
    const sprite = this.add.sprite(p.pose?.x ?? 0, p.pose?.y ?? 0, key, 0).setOrigin(0.5, 1).setScale(PERSON_SCALE).setVisible(false);
    const tag = this.add
      .text(0, 0, p.name.split(' ')[0], { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '8px', color: '#ffffff', stroke: '#5c4e92', strokeThickness: 2 })
      .setOrigin(0.5, 1)
      .setResolution(4)
      .setDepth(8500)
      .setVisible(false);
    return { sprite, tag, bubble: new Bubble(this), key, wanted: key, lastSay: p.say?.at ?? 0, placed: false };
  }

  private dropView(v: PeerView) {
    v.sprite.destroy();
    v.tag.destroy();
    v.bubble.destroy();
  }

  private updatePeers(dt: number) {
    const list = peers.getState().list;
    const scene = this.sceneName();
    const seen = new Set<string>();
    for (const p of list) {
      seen.add(p.uid);
      let v = this.views.get(p.uid);
      if (!v) {
        v = this.makeView(p);
        this.views.set(p.uid, v);
        // A chat line said just before I arrived is not replayed.
      }
      // Their look: swap once it is loaded.
      const want = personKey(p.look);
      if (want !== v.key && want !== v.wanted) {
        v.wanted = want;
        const view = v;
        ensurePerson(this.game, p.look)
          .then((key) => {
            if (!this.sys.isActive() || !view.sprite.active || key !== view.wanted) return;
            view.key = key;
            view.sprite.setTexture(key, 0);
          })
          .catch((e) => console.warn('[studyverse] character', e));
      }
      tagLook(v.tag, p.name.split(' ')[0], this.peerTagStatus(p), false);
      if (p.say && p.say.at !== v.lastSay) {
        v.lastSay = p.say.at;
        // Speech bubbles can be turned off (account setting); emotes always show.
        if (emoteOf(p.say.text) !== null || (friends.getState().bubbles && this.hears(p))) v.bubble.say(p.say.text);
      }
      const pose = p.pose;
      const here = !!pose && pose.scene === scene;
      v.sprite.setVisible(here);
      v.tag.setVisible(here && !this.peerAnonymous(p));
      if (!pose || !here) {
        v.placed = false;
        v.bubble.follow(v.sprite.x, v.tag.y - 9, false);
        continue;
      }
      const dx = pose.x - v.sprite.x;
      const dy = pose.y - v.sprite.y;
      const d = Math.hypot(dx, dy);
      // Jump straight to the first known position instead of sliding across the map.
      if (!v.placed || d > 80) {
        v.sprite.setPosition(pose.x, pose.y);
        v.placed = true;
      } else if (d > 0.5) {
        const step = Math.min(d, SPEED * 1.5 * dt);
        v.sprite.x += (dx / d) * step;
        v.sprite.y += (dy / d) * step;
      }
      if (v.key === v.wanted || this.textures.exists(v.key)) {
        if (pose.sitting) v.sprite.play(seatAnim(v.key, isSeatPose(pose.seat) ? pose.seat : 'desk'), true);
        else v.sprite.play(personAnim(v.key, pose.moving || d > 2 ? 'walk' : 'idle', pose.dir), true);
      }
      v.sprite.setDepth(pose.sitting && typeof pose.z === 'number' ? pose.z : v.sprite.y);
      v.tag.setPosition(v.sprite.x, v.sprite.y - (pose.sitting && pose.seat === 'lie' ? 18 : PERSON.h) + (pose.sitting ? this.tagShift(v.sprite.x, v.sprite.y) : 0));
      v.bubble.follow(v.sprite.x, v.tag.y - 9, true);
    }
    for (const [uid, v] of this.views)
      if (!seen.has(uid)) {
        this.dropView(v);
        this.views.delete(uid);
      }
  }

  private fitZoom(worldW: number, worldH: number) {
    const { width, height } = this.scale;
    const cam = this.cameras.main;
    if (!this.fixedCamera()) {
      // Close in, so people and houses read big: about 15 tiles across a laptop window at 4x, more zoom on big screens.
      const base = Phaser.Math.Clamp(Math.floor(Math.min(width / 240, height / 150)), 2, 6);
      cam.setZoom(Phaser.Math.Clamp(base + this.zoomBias, 2, 8));
      const pad = this.cameraPad();
      cam.setBounds(-pad, -pad, worldW + 2 * pad, worldH + 2 * pad);
      this.roomView = null;
      return;
    }
    if (!this.wholeRoom()) {
      // Rooms fill the screen edge to edge (no frame around them) and the camera walks with you.
      const cover = Math.max(width / worldW, height / worldH);
      cam.setZoom(Math.min(10, Math.ceil(cover * 2) / 2 + this.zoomBias * 0.5));
      // On touch screens the controls cover the bottom: let the camera look past the bottom wall by that much, so I'm
      // never hidden under them by the door.
      cam.setBounds(0, 0, worldW, worldH + this.controlsInset() / cam.zoom);
      this.roomView = null;
      return;
    }
    cam.removeBounds();
    // Decorating: the room is shown whole, like a diorama, centred in the space between the bars at the top and the bottom,
    // with the warm wall (the backdrop) around them. Zoom goes in half steps so pixels stay even. Only when the
    // whole room would be tiny (a phone held upright with the house) does the camera come in to 2x and follow you
    // along the side that does not fit.
    const { top } = this.insets();
    // On touch screens the satchel and the thumb controls cover the bottom too.
    const bottom = Math.max(this.insets().bottom, this.controlsInset());
    const free = Math.max(100, height - top - bottom);
    const fit = Math.min((width - 24) / worldW, (free - 24) / worldH);
    const whole = Math.floor(fit * 2) / 2;
    const z = whole >= 1.5 ? Phaser.Math.Clamp(whole, 1, 6) : 2;
    cam.setZoom(z);
    this.roomView = { worldW, worldH, top, bottom, z };
    this.followRoom();
  }

  /** Hook: true inside my own house (not while visiting someone). */
  protected atHome(): boolean {
    return false;
  }

  /** The town panel's Go to my house: fade out and step inside my own house, from wherever I am. */
  private goHome() {
    if (this.atHome()) return bus.emit('toast', "You're already home.");
    if (gameStore.getState().active) return bus.emit('toast', "You're in the middle of a session at the library. Your house will be there after.");
    if (this.sitting) this.standUp();
    this.frozen = true;
    this.cameras.main.fadeOut(220, 42, 26, 16);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('House', { from: 'island' }));
  }

  /** Hook: show the whole room at once (the house while decorating). */
  protected wholeRoom(): boolean {
    return false;
  }
  /** Outdoors: how far past the map's edge the camera may look (the town's open sea). */
  protected cameraPad(): number {
    return 0;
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
  /** On touch screens: how much of the bottom of the game (in game pixels) the thumb controls and the satchel cover. */
  private controlsInset(): number {
    if (typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches) return 0;
    const rect = this.game.canvas.getBoundingClientRect();
    if (!rect.height) return 0;
    let top = rect.bottom;
    for (const sel of ['.satchel', '.joystick', '.act']) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (r?.height) top = Math.min(top, r.top - 6);
    }
    return Math.max(0, rect.bottom - top) * (this.scale.height / rect.height);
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
    this.skyOverlay.setFillStyle(this.indoorTint() ?? this.outdoorTint() ?? SKY_TINT[this.phase]);
    const lit = this.phase !== 'day' || this.indoorTint() !== null;
    this.glows.forEach((l) => l.setVisible(lit));
    this.onSky(this.phase);
  }

  /** Outdoor scenes with finer light (the garden's morning and golden hour) return their own tint. */
  protected outdoorTint(): number | null {
    return null;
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
  /** Whether the place fades to evening around you while you study (rooms do; outdoors does not). */
  protected studyDims(): boolean {
    return this.fixedCamera();
  }
  private setupStudyLight() {
    if (!this.studyDims()) return;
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
    if ((e.key === 'r' || e.key === 'R') && this.sitting) this.turnAround();
  }

  /** Hook: Q while sitting. Seats that can be sat on either way round (benches) turn you to face the other way. */
  protected turnAround() {}

  // ---------- the camera: follow, look ahead, drag to look around ----------

  private cam = { x: 0, y: 0, leadX: 0, leadY: 0, lookX: 0, lookY: 0, snap: true };
  private zoomBias = 0;
  private titleWasUp = false;
  private homing = 0;
  /** The view behind the starting page, in world pixels (with how far it drifts side to side); null: follow the player. */
  protected titleView(): { x: number; y: number; drift: number } | null {
    return null;
  }
  private drag: { x: number; y: number; lookX: number; lookY: number; moved: boolean } | null = null;

  /** Each frame: ease towards the player, a little ahead of where they walk, plus wherever they dragged the view. */
  private updateCamera(dt: number, vx: number, vy: number) {
    if (this.roomView) return this.followRoom();
    const cam = this.cameras.main;
    const c = this.cam;
    const ease = (k: number) => 1 - Math.exp(-k * dt);
    const view = isTitleUp() ? this.titleView() : null;
    if (view) {
      // Behind the starting page: a slow drift across the scene's prettiest spot, placed where the words are not (the
      // right on wide screens, the top on phones). Closing the page eases the camera back to the player.
      const viewW = cam.width / cam.zoom;
      const viewH = cam.height / cam.zoom;
      const wide = cam.width > 760;
      const drift = Math.sin(this.time.now / 9000) * view.drift;
      const tx = view.x + drift - (wide ? viewW * 0.22 : 0);
      const ty = view.y + (wide ? 0 : viewH * 0.22);
      if (c.snap || !this.titleWasUp) {
        c.x = tx;
        c.y = ty;
        c.snap = false;
      } else {
        c.x += (tx - c.x) * ease(2);
        c.y += (ty - c.y) * ease(2);
      }
      this.titleWasUp = true;
      cam.centerOn(c.x, c.y);
      return;
    }
    if (this.titleWasUp) {
      // Back from the view: drift home gently rather than snapping.
      this.titleWasUp = false;
      this.homing = 1.2;
    }
    if (this.homing > 0) this.homing -= dt;
    const moving = vx !== 0 || vy !== 0;
    // Walking brings the view back to you; a drag keeps it where you left it.
    if (moving && !this.drag) {
      c.lookX -= c.lookX * ease(3);
      c.lookY -= c.lookY * ease(3);
    }
    const viewW = cam.width / cam.zoom;
    const viewH = cam.height / cam.zoom;
    c.lookX = Phaser.Math.Clamp(c.lookX, -viewW * 0.6, viewW * 0.6);
    c.lookY = Phaser.Math.Clamp(c.lookY, -viewH * 0.6, viewH * 0.6);
    c.leadX += (vx * viewW * 0.12 - c.leadX) * ease(2);
    c.leadY += (vy * viewH * 0.12 - c.leadY) * ease(2);
    const tx = this.player.x + c.leadX + c.lookX;
    const ty = this.player.y - 12 + c.leadY + c.lookY;
    if (c.snap) {
      c.x = tx;
      c.y = ty;
      c.snap = false;
    } else {
      const k = this.drag?.moved ? 30 : this.homing > 0 ? 2.5 : 7;
      c.x += (tx - c.x) * ease(k);
      c.y += (ty - c.y) * ease(k);
    }
    cam.centerOn(c.x, c.y);
  }

  private onPointerDown(pointer: Phaser.Input.Pointer) {
    if (isUiBlocking() || this.frozen) return;
    this.drag = { x: pointer.x, y: pointer.y, lookX: this.cam.lookX, lookY: this.cam.lookY, moved: false };
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    const d = this.drag;
    if (!d || !pointer.isDown || this.roomView) return;
    const dx = pointer.x - d.x;
    const dy = pointer.y - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 8) d.moved = true;
    if (!d.moved) return;
    // Drag the world: the view moves the other way from the finger.
    const z = this.cameras.main.zoom;
    this.cam.lookX = d.lookX - dx / z;
    this.cam.lookY = d.lookY - dy / z;
    this.target = null;
  }

  private onPointerUp(pointer: Phaser.Input.Pointer) {
    const d = this.drag;
    this.drag = null;
    if (!d || d.moved) return;
    this.onTap(pointer);
  }

  /** A tap (not a drag): stand up, use what was tapped, or walk there. */
  private onTap(pointer: Phaser.Input.Pointer) {
    if (isUiBlocking() || this.frozen) return;
    if (this.sitting) {
      this.tryStandUp();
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

  /** Walk toward a point (stops at the first thing in the way, like a tap). */
  protected walkTowards(x: number, y: number) {
    this.target = new Phaser.Math.Vector2(x, y);
  }

  /** Arrow keys or the joystick took over (a planned walk stops). */
  protected onManualMove() {}

  /** Whether I am still walking toward a target. */
  protected walking() {
    return !!this.target;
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
      this.tryStandUp();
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
      : [`Pip wants to study with you. Sit anywhere and ${hint.study}.`, 'Pip nuzzles your hand.'];
    bus.emit('toast', lines[Math.floor(Math.random() * lines.length)]);
  }

  update(_time: number, delta: number) {
    this.built = true;
    const dt = Math.min(0.05, delta / 1000);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    let vx = 0;
    let vy = 0;

    if (this.sitting && !isUiBlocking()) {
      const k = this.keys;
      if ([k.LEFT, k.RIGHT, k.UP, k.DOWN, k.A, k.D, k.W, k.S].some((key) => key.isDown) || Math.hypot(stick.x, stick.y) > 0.4) this.tryStandUp();
    }
    this.studySparkles(dt);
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
      if (vx || vy) {
        this.target = null;
        this.onManualMove();
      }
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
    const pose = {
      scene: this.sceneName(),
      x: this.player.x,
      y: this.player.y,
      dir: this.dir,
      moving: len > 0,
      sitting: this.sitting,
      seat: this.sitting ? this.seatPose : null,
      z: this.furnSeat ? this.furnSeat.depth : null,
      ...this.statusForPose(),
    };
    if (townsEnabled) publishHere(pose);
    else publishPose(pose);
    this.updatePeers(dt);
    this.updateCamera(dt, len > 0 ? vx : 0, len > 0 ? vy : 0);
    this.followStudyLight();
    const lying = this.sitting && this.seatPose === 'lie';
    this.myTag.setPosition(
      Math.round(this.player.x),
      Math.round(this.player.y - (lying ? 18 : PERSON.h) + (this.sitting ? this.tagShift(this.player.x, this.player.y) : 0)),
    );
    this.tagTimer -= dt;
    if (this.tagTimer < 0) {
      this.tagTimer = 0.5;
      const st = this.statusForPose();
      tagLook(this.myTag, (together.getState().me?.name || 'You').split(' ')[0], this.myTagStatus(st), true);
      // A café drink waits beside me while I focus.
      const g = gameStore.getState();
      const cup = !!g.active && !!g.treat && this.sitting;
      if (cup && !this.cup) this.cup = this.add.container(0, 0, [this.add.rectangle(0, 0, 5, 5, 0xfbf3df).setStrokeStyle(1, 0x754c60), this.add.rectangle(0, -3, 3, 1, 0x8a5a3c)]);
      if (!cup && this.cup) {
        this.cup.destroy();
        this.cup = undefined;
      }
      this.cup?.setPosition(Math.round(this.player.x + 10), Math.round(this.player.y - 14)).setDepth(this.player.depth + 2);
    }
    this.myBubble.follow(this.player.x, this.myTag.y - 9, true);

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

  /** Stand up, unless you're studying here: then you stay put until the session is paused or ended. */
  private tryStandUp() {
    const a = gameStore.getState().active;
    if (this.studying && a && a.pausedAt === null) {
      if (Date.now() - this.lockToastAt > 2500) {
        this.lockToastAt = Date.now();
        bus.emit('toast', "You're focusing. Pause or end the session to get up.");
      }
      return;
    }
    this.standUp();
  }

  // ---------------- Studying anywhere ----------------

  /** How far (px) you may be from a seat for a session to sit you there. Rooms: anywhere; outdoors overrides. */
  protected studyReach() {
    return Infinity;
  }

  /** Hook: no free seat at all. Places where you can sit anywhere (the garden's grass) sit you down and return true. */
  protected sitOnGround(): boolean {
    return false;
  }

  /** Hook: no free seat near enough. Most scenes send you to the library. */
  protected studyElsewhere() {}

  /**
   * A session started (or is running as you arrive): study right here. Sitting already: stay. Otherwise sit at the
   * free seat nearest to `near` (where you sat before a reload) or to you, if one is within reach; if none is,
   * studyElsewhere().
   */
  protected studyHere(animate: boolean, near?: StudyPlace) {
    const a = gameStore.getState().active;
    if (!a) return;
    if (!this.sitting) {
      const from = near ?? { x: this.player.x, y: this.player.y };
      const reach = near ? Infinity : this.studyReach();
      const seats = this.interactables
        .filter((it) => it.seat && (!it.when || it.when()))
        .map((it) => ({ it, d: Math.hypot(it.x - from.x, it.y - from.y) }))
        .filter((s) => s.d <= reach)
        .sort((p, q) => p.d - q.d);
      for (const { it } of seats) {
        if (near) this.player.setPosition(it.x, it.y);
        it.act();
        if (this.sitting) break;
      }
    }
    // Outdoors (the garden): no free seat, so you sit down on the grass right where you are.
    if (!this.sitting && this.sitOnGround() && animate) bus.emit('toast', 'Every seat is taken, so you sit on the grass. Any open spot works.');
    if (!this.sitting) {
      if (animate) bus.emit('toast', 'No free seat nearby, so off to the library!');
      this.studyElsewhere();
      return;
    }
    this.studying = true;
    setStudyPlace({ scene: this.scene.key, x: this.player.x, y: this.player.y });
    this.pipAway = a.power === 'explore';
    if (animate) bus.emit('toast', this.pipAway ? 'You open your books right here. Pip sets off into the mist while you focus.' : 'You open your books right here. Focus time!');
  }

  /**
   * Sit on a picnic blanket whose top-left is (px, py): two places on the blanket, facing you. Returns whether you
   * sat down (false: both places are taken).
   */
  protected sitAtPicnic(px: number, py: number, seats: 2 | 4 | 6 = 2): boolean {
    // Two places on the small blanket; the big ones have a back row and a front row.
    const per = seats / (seats === 2 ? 1 : 2);
    const rows = seats === 2 ? [py + 24] : [py + 22, py + 34];
    const spots = rows.flatMap((y) => Array.from({ length: per }, (_, i) => ({ x: px + 12 + i * 15, y })));
    const spot = spots.find((p) => !this.partnerAt(p.x, p.y));
    if (!spot) {
      bus.emit('toast', 'Every place on the blanket is taken.');
      return false;
    }
    this.sitOn(spot.x, spot.y, 'front', spot.y + 1, spot.x + 6, rows[rows.length - 1] + 6);
    return true;
  }

  /** The session ended (or was discarded): you can get up again. */
  protected doneStudying() {
    if (!this.studying) return;
    this.studying = false;
    this.pipAway = false;
    this.hearts(this.player.x, this.player.y - 28, 0xffd36e, 6);
  }

  /** Follows the store: call once from create() in scenes where you can study anywhere. `near`: where to sit on arrival. */
  protected studyAnywhere(near?: StudyPlace, sitOnArrival = true) {
    this.studying = false;
    this.onCleanup(
      gameStore.subscribe((s, prev) => {
        if (s.active && !prev.active) this.studyHere(true);
        if (!s.active && prev.active) this.doneStudying();
      }),
    );
    if (sitOnArrival && gameStore.getState().active) this.time.delayedCall(10, () => this.studyHere(false, near));
  }

  /** Studying: little sparkles in the subject's colour over your head. */
  private studySparkles(dt: number) {
    const a = gameStore.getState().active;
    if (!this.studying || !a || a.pausedAt !== null) return;
    this.studyMote -= dt;
    if (this.studyMote > 0) return;
    this.studyMote = 0.22;
    const subj = subjectById(gameStore.getState().subjects, a.subjectId);
    const tint = Phaser.Display.Color.HexStringToColor(subj?.color ?? '#ffd36e').color;
    this.sparkle(this.player.x - 6 + Math.random() * 12, this.player.y - 30, tint, 18);
  }

  /** Whether someone else is sitting (or lying) at this spot in this scene right now. */
  /**
   * Where a seated person's name tag goes, so it never covers the person sharing their seat (the same rule on every
   * screen): someone sitting just above (a side sofa, a booth) puts the tag under the feet; someone just to the left
   * (a bench, a front sofa) raises it a line, so the two tags sit staggered instead of on top of each other.
   */
  private tagShift(x: number, y: number): number {
    const sitters: { x: number; y: number }[] = [];
    if (this.sitting) sitters.push({ x: this.player.x, y: this.player.y });
    for (const [uid, v] of this.views) if (v.sprite.visible && peers.getState().list.find((p) => p.uid === uid)?.pose?.sitting) sitters.push(v.sprite);
    const others = sitters.filter((o) => Math.abs(o.x - x) > 0.5 || Math.abs(o.y - y) > 0.5);
    if (others.some((o) => Math.abs(o.x - x) < 14 && y - o.y > 8 && y - o.y < 44)) return PERSON.h + 14;
    if (others.some((o) => Math.abs(o.y - y) < 6 && x - o.x > 0 && x - o.x < 30)) return -9;
    return 0;
  }

  protected partnerAt(x: number, y: number, dx = 6, dy = 6): boolean {
    return someoneSittingAt(this.sceneName(), x, y, dx, dy);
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

  /** True once the place is fully built (its first frame), so every table and wall is in place. */
  private built = false;

  /** Whether I could stand with my feet at (x, y): nothing solid there and no water. */
  protected standFree(x: number, y: number): boolean {
    const b = this.player.body as Phaser.Physics.Arcade.Body;
    // Where the body would be with my feet at (x, y) (from the sprite, as the body only catches up on the next step).
    const bx = x + this.player.scaleX * (b.offset.x - this.player.displayOriginX);
    const by = y + this.player.scaleY * (b.offset.y - this.player.displayOriginY);
    if (this.physics.overlapRect(bx + 0.5, by + 0.5, b.width - 1, b.height - 1, false, true).length) return false;
    const { width, height } = this.physics.world.bounds;
    if (bx < 0 || by < 0 || bx + b.width > width || by + b.height > height) return false;
    for (const layer of this.children.list) {
      if (!(layer instanceof Phaser.Tilemaps.TilemapLayer)) continue;
      for (const [cx, cy] of [[bx + 0.5, by + 0.5], [bx + b.width - 0.5, by + 0.5], [bx + 0.5, by + b.height - 0.5], [bx + b.width - 0.5, by + b.height - 0.5]]) {
        if (layer.getTileAtWorldXY(cx, cy, true)?.collides) return false;
      }
    }
    return true;
  }

  /** Interactions for every seat among these pieces: sit on a free spot, or lie in bed. Each seat is offered from the
   *  first open side next to it (in front, then behind, then either end, low or halfway up), so a chair on the far side of a table is
   *  reached from behind it instead of from on top of the table. */
  protected seatsFor(pieces: { item: RoomItem; x: number; y: number }[]): Interactable[] {
    const out: Interactable[] = [];
    for (const p of pieces) {
      const seat = SEATS[p.item];
      if (!seat) continue;
      const { w, h } = roomItemSize(p.item);
      const bottom = p.y + h;
      // A seat's own approach (`from`) comes first when it has one; the open sides are the fallback.
      const sides = [
        ...(seat.from ? [{ x: p.x + seat.from.dx, y: p.y + seat.from.dy }] : []),
        { x: p.x + w / 2, y: bottom + 9 },
        { x: p.x + w / 2, y: p.y - 3 },
        { x: p.x - 7, y: bottom - 3 },
        { x: p.x + w + 7, y: bottom - 3 },
        { x: p.x - 7, y: p.y + h / 2 },
        { x: p.x + w + 7, y: p.y + h / 2 },
      ];
      let chosen: { x: number; y: number } | null = null;
      const standAt = () => {
        if (chosen) return chosen;
        if (!this.built) return sides[0];
        chosen = sides.find((c) => this.standFree(c.x, c.y)) ?? sides[0];
        return chosen;
      };
      out.push({
        get x() {
          return standAt().x;
        },
        get y() {
          const c = standAt();
          return c === sides[0] && !seat.from ? bottom + 4 : c.y;
        },
        r: Math.max(18, w / 2 + 6),
        label: seat.label,
        seat: seat.pose !== 'lie',
        act: () => {
          const spot = seat.spots.map((s) => ({ x: p.x + s.dx, y: p.y + s.dy })).find((s) => !this.partnerAt(s.x, s.y));
          if (!spot) {
            bus.emit('toast', 'No room left there.');
            return;
          }
          // Lying people go between the bed and its duvet; sitters just in front of their seat.
          const stand = standAt();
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
