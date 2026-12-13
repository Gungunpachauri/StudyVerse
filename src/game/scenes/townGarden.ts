import Phaser from 'phaser';
import { hint } from '../hints';
import { TILE, TIME_SCALE } from '../../config';
import { bus } from '../events';
import { gameStore, subjectById } from '../../store/store';
import { peers } from '../../net/peers';
import { ARBOUR_TABLE, firstName, live, liveReady, myUid, openLily, POND_GOAL, setGardenSeat, startTable, type Lily } from '../../net/townLive';
import { activeMinutes, dayKey } from '../../logic/time';
import { hash } from '../art/draw';
import { PROP } from '../art/generate';
import { skyPhase, type SkyPhase } from '../sky';
import { placeFurniture, type Piece } from '../world/furniture';
import { inTownPond } from '../world/townMap';
import type { Spot } from '../world/islandMap';
import type { Interactable } from './WorldScene';
import type { CornerApi } from './townCorners';
import {
  ARBOUR_CHAIRS,
  ARBOUR_TABLE_AT as T,
  LITTLE_RUGS,
  RUG_SEATS,
  CRATE,
  DECK,
  GARDEN_AREA,
  GARDEN_LAMPS,
  GARDEN_SEATS,
  gardenSeatAt,
  GROUP_NAMES,
  GROUP_SEATS,
  inGardenPx,
  peerInGarden,
  PICNIC_TABLES,
  POND_BENCHES,
  STUMP,
  type GardenSeat,
  type SeatGroup,
} from '../world/gardenMap';

// The Study Garden (design board 10), part of the town now: the pond park west of the square. A rose arbour with a
// long table for six (one shared timer), two picnic tables for two and three solo spots. It follows the time of
// day: string lights warm up at golden hour, lanterns and lamps at dusk, and fireflies gather over the pond, one for
// each person focusing here. A finished session here opens a lily on the pond for the day. Nothing wilts.

/** The light of the day, a little finer than the sky: morning and golden hour are both "day" elsewhere. */
export type GardenLight = 'morning' | 'day' | 'gold' | 'dusk' | 'night';
export function gardenLight(phase: SkyPhase, mode: string, now = new Date()): GardenLight {
  if (phase !== 'day' || mode !== 'auto') return phase;
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < 8.5) return 'morning';
  if (h >= 16) return 'gold';
  return 'day';
}

/** The long table for six: two tables end to end, three matching chairs behind it and the same three seen from behind. */
const ARBOUR_ART: Piece[] = [
  { item: 'table', x: T.x, y: T.y, depth: T.y + 32, block: [T.x + 2, T.y + 12, 92, 16] },
  { item: 'table', x: T.x + 48, y: T.y, depth: T.y + 32 },
  ...ARBOUR_CHAIRS.flatMap((x): Piece[] => [
    { item: 'chairDown', x, y: T.y - 16, depth: T.y + 16 },
    { item: 'chairUp', x, y: T.y + 20, depth: T.y + 50 },
  ]),
  { item: 'laptop', x: T.x + 36, y: T.y + 6, depth: T.y + 33 },
  { item: 'notebooks', x: T.x + 70, y: T.y + 8, depth: T.y + 33 },
];
/** Bulbs of the string lights down both posts and along the trellis beam. */
const BULBS: [number, number][] = [
  ...Array.from({ length: 7 }, (_, i): [number, number] => [DECK.x + 7, DECK.y + 12 + i * 10]),
  ...Array.from({ length: 7 }, (_, i): [number, number] => [DECK.x + DECK.w - 5, DECK.y + 12 + i * 10]),
  ...Array.from({ length: 10 }, (_, i): [number, number] => [DECK.x + 10 + i * 10, DECK.y + 7 + Math.round(7 * Math.sin((i / 9) * Math.PI))]),
];
/** The sounds you could hear, by the light (for the welcome). */
const SOUNDS: Record<GardenLight, string> = {
  morning: 'birdsong and water',
  day: 'water and wind in the leaves',
  gold: 'birdsong and water',
  dusk: 'crickets and water',
  night: 'crickets',
};
const POND_MID = { x: 14.5 * TILE, y: 23 * TILE };

export interface GardenApi extends CornerApi {
  /** Whether my study timer is running here (not paused). */
  studying: () => boolean;
}

/** Builds the garden in the town. `stood` must be called when I get up from any seat. */
export function buildTownGarden(api: GardenApi): { its: Interactable[]; update: (dt: number) => void; stood: () => void } {
  const { scene } = api;
  const its: Interactable[] = [];
  let mySeat: GardenSeat | null = null;
  let light: GardenLight | null = null;
  let inside = false;
  let welcomed = false;
  const bulbs: Phaser.GameObjects.Image[] = [];
  const bulbGlows: Phaser.GameObjects.Image[] = [];
  const lanterns: Phaser.GameObjects.Image[] = [];
  const lamps: Phaser.GameObjects.Image[] = [];
  const flies: { img: Phaser.GameObjects.Image; t: number }[] = [];
  const lilyViews = new Map<string, Phaser.GameObjects.GameObject[]>();
  const plates = new Map<SeatGroup, Phaser.GameObjects.Text>();
  const block = (x: number, y: number, w: number, h: number) => api.block(x, y, w, h);

  // The open water, for the lilies.
  const pondInner: Spot[] = [];
  for (let y = GARDEN_AREA.y; y < GARDEN_AREA.y + GARDEN_AREA.h; y++)
    for (let x = GARDEN_AREA.x; x < GARDEN_AREA.x + GARDEN_AREA.w; x++)
      if (inTownPond(x, y) && [[0, 1], [1, 0], [0, -1], [-1, 0]].every(([dx, dy]) => inTownPond(x + dx, y + dy))) pondInner.push({ x, y });

  // ---- The arbour: the deck, the trellis and its posts, the table for four, the crate, lanterns and string lights ----
  scene.add.image(DECK.x, DECK.y, 'garden-deck').setOrigin(0).setDepth(-7);
  scene.add.image(DECK.x - 4, DECK.y - 40, 'garden-trellis').setOrigin(0).setDepth(DECK.y);
  block(DECK.x - 4, DECK.y - 8, DECK.w + 8, 8);
  for (const x of [DECK.x - 6, DECK.x + DECK.w - 4]) {
    scene.add.image(x, DECK.y - 2, 'garden-post').setOrigin(0).setDepth(DECK.y + DECK.h - 4);
    block(x + 2, DECK.y + DECK.h - 14, 6, 10);
  }
  placeFurniture(scene, ARBOUR_ART, block);
  scene.add.image(CRATE.x, CRATE.y, 'book-crate').setOrigin(0).setDepth(CRATE.y + 16);
  block(CRATE.x, CRATE.y + 8, 20, 8);
  for (const x of [DECK.x - 4, DECK.x + DECK.w - 2]) {
    lanterns.push(scene.add.image(x, DECK.y + DECK.h - 30, 'lantern', 0).setOrigin(0, 0).setDepth(DECK.y + DECK.h + 2));
    api.addLight(x + 4, DECK.y + DECK.h - 24, 48, 0.6);
  }
  for (const [x, y] of BULBS) {
    bulbs.push(scene.add.image(x, y, 'bulb', 0).setOrigin(0.5, 0).setDepth(DECK.y + DECK.h + 3));
    const g = scene.add.image(x, y + 2, 'glow').setDisplaySize(14, 14).setBlendMode(Phaser.BlendModes.ADD).setDepth(9001).setAlpha(0.5).setVisible(false);
    scene.tweens.add({ targets: g, alpha: 0.3, duration: 700 + Math.random() * 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    bulbGlows.push(g);
  }

  // ---- The picnic tables, the water bench, the blanket and the stump ----
  for (const p of PICNIC_TABLES) {
    // The whole table under the one sitting on its north bench, and its top again over their lap, so they sit at it.
    scene.add.image(p.x, p.y, 'picnic-table').setOrigin(0).setDepth(p.y + 2);
    scene.add.image(p.x, p.y + 7, 'picnic-table').setOrigin(0).setCrop(0, 7, 44, 21).setY(p.y).setDepth(p.y + 20);
    block(p.x, p.y + 2, 44, 30);
  }
  // The pond benches face the water: the seat under the sitters, its backrest towards you, over them.
  for (const b of POND_BENCHES) {
    scene.add.image(b.x, b.y - 12, 'bench').setOrigin(0.5, 0).setDepth(b.y - 2);
    scene.add.image(b.x, b.y - 5, 'bench-back').setOrigin(0.5, 0).setDepth(b.y + 3);
    block(b.x - 15, b.y - 10, 30, 8);
  }
  for (const r of LITTLE_RUGS) scene.add.image(r.x, r.y, 'little-rug').setOrigin(0).setDepth(-6);
  scene.add.image(STUMP.x, STUMP.y + 2, 'props', PROP.stump).setOrigin(0.5, 1).setDepth(STUMP.y - 8);
  for (const l of GARDEN_LAMPS) {
    lamps.push(scene.add.image(l.x, l.y, 'lamp', 0).setOrigin(0.5, 1).setDepth(l.y));
    block(l.x - 3, l.y - 5, 6, 5);
    api.addLight(l.x, l.y - 24, 56, 0.55);
  }
  // Sunflowers by the east lawn table.
  for (const x of [424, 436]) scene.add.image(x, 500, 'props', PROP.sunflower).setOrigin(0.5, 1).setDepth(500);

  /** Where you stand to sit down at a seat, and where you get up to. */
  const standFor = (seat: GardenSeat) => {
    if (seat.stand) return seat.stand;
    return { x: seat.x, y: seat.y + 10 };
  };
  const seatDepth = (seat: GardenSeat) => {
    if (seat.group === 'arbour') return seat.pose === 'front' ? T.y + 17 : T.y + 43;
    // Picnic tables: on the north bench between the table and its top drawn again; on the south bench in front.
    if (seat.group.startsWith('picnic')) return seat.pose === 'front' ? seat.y - 6 : seat.y + 4;
    return seat.y + 1;
  };
  const sitAt = (seat: GardenSeat) => {
    if (api.partnerAt(seat.x, seat.y, 5, 5)) return bus.emit('toast', 'Someone is already sitting there.');
    const stand = standFor(seat);
    api.sitOn(seat.x, seat.y, seat.pose, seatDepth(seat), stand.x, stand.y);
    mySeat = seat;
    setGardenSeat(seat.group);
    if (gameStore.getState().active) gameStore.getState().tagActive({ place: 'garden', seat: GROUP_NAMES[seat.group] });
    else bus.emit('toast', seat.group === 'arbour' ? `The arbour table. To study, ${hint.study}: whoever sits here next can join your timer.` : `A good spot in the Study Garden. To study right here, ${hint.study}.`);
  };
  for (const seat of GARDEN_SEATS) {
    const stand = standFor(seat);
    its.push({
      x: stand.x,
      y: stand.y,
      r: seat.group.startsWith('picnic') ? 20 : 14,
      seat: true,
      get label() {
        return seat.group === 'arbour' ? 'Sit at the arbour table (one shared timer)' : `Sit: ${GROUP_NAMES[seat.group].toLowerCase()}`;
      },
      act: () => sitAt(seat),
      when: () => !api.partnerAt(seat.x, seat.y, 5, 5) && mySeat !== seat,
    });
  }
  its.push({ x: CRATE.x + 10, y: CRATE.y + 22, r: 18, label: 'Open the book crate (sounds and sky)', act: () => bus.emit('open-garden-crate') });
  // A plate over the arbour while anyone sits there: how many, and the shared timer. (The sign at the arch lists every seat.)
  const plateAt: [SeatGroup, number, number][] = [['arbour', T.x + 16, DECK.y - 42]];
  for (const [g, x, y] of plateAt)
    plates.set(
      g,
      scene.add
        .text(x, y, '', { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '6px', color: '#231520', backgroundColor: '#fbf3df' })
        .setPadding(2, 1, 2, 1)
        .setOrigin(0.5, 1)
        .setResolution(4)
        .setDepth(8400)
        .setVisible(false),
    );

  // ---- Lilies: today's, and one more each time a garden session finishes ----
  const lilies = (): Lily[] => {
    if (liveReady()) return live.getState().lilies;
    const s = gameStore.getState();
    const today = dayKey(Date.now());
    return s.sessions
      .filter((r) => r.place === 'garden' && r.completed && dayKey(r.endedAt) === today)
      .map((r) => ({ uid: 'me', name: 'You', subject: subjectById(s.subjects, r.subjectId)?.name ?? 'Study', min: r.minutes, at: r.endedAt }))
      .reverse();
  };
  const drawLilies = () => {
    const list = lilies();
    const white = list.length >= POND_GOAL;
    const used = new Set<number>();
    const keep = new Set<string>();
    if (!pondInner.length) return;
    for (const l of list) {
      const key = `${l.uid}:${l.at}`;
      keep.add(key);
      let i = Math.floor(hash(l.at % 100003, l.uid.length * 31 + l.name.length) * pondInner.length);
      while (used.has(i) && used.size < pondInner.length) i = (i + 1) % pondInner.length;
      used.add(i);
      const old = lilyViews.get(key);
      if (old) {
        (old[0] as Phaser.GameObjects.Image).setFrame(white ? 1 : 0);
        continue;
      }
      const c = pondInner[i];
      const img = scene.add.image(c.x * TILE + 8, c.y * TILE + 8, 'lily', white ? 1 : 0).setDepth(-7.5).setScale(0.2);
      scene.tweens.add({ targets: img, scale: 1, duration: 900, ease: 'Back.easeOut' });
      const mine = l.uid === 'me' || l.name === 'You' || l.uid === myUid();
      const label = scene.add
        .text(img.x, img.y + 6, mine ? 'your lily' : firstName(l.name), { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '5px', color: '#231520' })
        .setOrigin(0.5, 0)
        .setResolution(4)
        .setAlpha(0.8)
        .setDepth(-7.4)
        .setVisible(mine || list.length <= 8);
      lilyViews.set(key, [img, label]);
    }
    for (const [key, views] of lilyViews)
      if (!keep.has(key)) {
        views.forEach((v) => v.destroy());
        lilyViews.delete(key);
      }
  };
  drawLilies();
  api.onCleanup(live.subscribe((s, prev) => s.lilies !== prev.lilies && drawLilies()));

  /** The first person to start at the arbour starts its shared timer; the others join it from the study panel. */
  const startArbour = () => {
    const a = gameStore.getState().active;
    if (!a) return;
    const left = (a.plannedMin - activeMinutes(a, Date.now(), TIME_SCALE)) * (60000 / TIME_SCALE);
    startTable(ARBOUR_TABLE, Date.now() + left);
  };
  /** A session ended here: a finished one opens a lily on the pond (decoration only; the rewards are the usual ones). */
  const sessionOver = () => {
    const s = gameStore.getState();
    const rec = s.sessions[0];
    if (!s.lastOutcome?.completed || !rec || rec.id !== s.lastOutcome.sessionId || rec.place !== 'garden') return;
    const subject = subjectById(s.subjects, rec.subjectId)?.name ?? 'Study';
    openLily(subject, rec.minutes).catch(() => {});
    if (!liveReady()) drawLilies();
    scene.time.delayedCall(400, () => {
      const v = [...lilyViews.values()].at(-1)?.[0] as Phaser.GameObjects.Image | undefined;
      for (let i = 0; i < 10; i++) api.sparkle((v?.x ?? POND_MID.x) - 8 + Math.random() * 16, (v?.y ?? POND_MID.y) - 6, 0xf0c2c8, 20);
    });
    bus.emit('toast', `A lily opened on the pond: ${rec.minutes} min of ${subject}. It stays all day, then goes in your journal.`);
  };
  api.onCleanup(
    gameStore.subscribe((s, prev) => {
      // Studying at a garden seat counts as the garden (the town tags a session with where it starts).
      if (s.active && !prev.active && mySeat) {
        const seat = mySeat;
        // After the town's own tag (it subscribes later), so the session counts as the garden's.
        queueMicrotask(() => gameStore.getState().tagActive({ place: 'garden', seat: GROUP_NAMES[seat.group] }));
        if (seat.group === 'arbour') startArbour();
      }
      if (prev.active && !s.active) sessionOver();
    }),
  );

  const applyLight = (l: GardenLight) => {
    const strings = l === 'gold' || l === 'dusk' || l === 'night';
    const lit = l === 'dusk' || l === 'night';
    bulbs.forEach((b) => b.setFrame(strings ? 1 : 0));
    bulbGlows.forEach((g) => g.setVisible(strings));
    lanterns.forEach((x) => x.setFrame(lit ? 1 : 0));
    lamps.forEach((x) => x.setFrame(lit ? 1 : 0));
  };

  /** Everyone focusing in the garden right now (me included). */
  const focusing = (now: number) => {
    const others = peers.getState().list.filter((p) => peerInGarden(p.pose) && (p.pose!.focus ?? 0) > now).length;
    return others + (mySeat && api.studying() ? 1 : 0);
  };
  /** Fireflies over the pond at dusk and night: one for each person focusing here (up to 30). They drift off, never die. */
  const updateFlies = (now: number) => {
    const want = light === 'dusk' || light === 'night' ? Math.min(30, focusing(now)) : 0;
    while (flies.length < want) {
      const img = scene.add
        .image(POND_MID.x + (Math.random() - 0.5) * 150, POND_MID.y + (Math.random() - 0.5) * 50, 'firefly')
        .setDepth(9002)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0);
      scene.tweens.add({ targets: img, alpha: 1, duration: 1200 });
      scene.tweens.add({ targets: img, alpha: 0.35, duration: 500 + Math.random() * 700, yoyo: true, repeat: -1, delay: 1200 });
      flies.push({ img, t: 0 });
    }
    while (flies.length > want) {
      const f = flies.pop()!;
      scene.tweens.killTweensOf(f.img);
      scene.tweens.add({ targets: f.img, y: f.img.y - 80, x: f.img.x + 40, alpha: 0, duration: 2200, onComplete: () => f.img.destroy() });
    }
    for (const f of flies) {
      f.t -= 0.5;
      if (f.t > 0) continue;
      f.t = 2 + Math.random() * 3;
      scene.tweens.add({
        targets: f.img,
        x: Phaser.Math.Clamp(f.img.x + (Math.random() - 0.5) * 50, POND_MID.x - 80, POND_MID.x + 80),
        y: Phaser.Math.Clamp(f.img.y + (Math.random() - 0.5) * 24, POND_MID.y - 36, POND_MID.y + 30),
        duration: f.t * 1000,
        ease: 'Sine.easeInOut',
      });
    }
  };

  /** The arbour's plate (only while someone sits there). */
  const updateSeats = (now: number) => {
    const sitters = peers
      .getState()
      .list.filter((p) => p.pose?.sitting && peerInGarden(p.pose))
      .map((p) => ({ seat: gardenSeatAt(p.pose!.x, p.pose!.y), focus: (p.pose!.focus ?? 0) > now }));
    if (mySeat) sitters.push({ seat: mySeat, focus: !!gameStore.getState().active });
    for (const [g, plate] of plates) {
      const n = sitters.filter((s) => s.seat?.group === g).length;
      const t = g === 'arbour' ? live.getState().tables[ARBOUR_TABLE] : undefined;
      const left = t && t.endsAt > now && n ? ` · ${Math.max(1, Math.ceil((t.endsAt - now) / 60000))} min left` : '';
      plate.setText(`${g === 'arbour' ? 'Arbour' : 'Picnic table'} · ${n}/${GROUP_SEATS(g)}${left}`).setVisible(n > 0);
    }
  };

  let timer = 0;
  return {
    its,
    stood: () => {
      if (!mySeat) return;
      mySeat = null;
      setGardenSeat(null);
    },
    update: (dt: number) => {
      timer -= dt;
      if (timer > 0) return;
      timer = 0.5;
      const now = Date.now();
      const l = gardenLight(skyPhase(gameStore.getState().settings.sky), gameStore.getState().settings.sky);
      if (l !== light) applyLight((light = l));
      // Walking in: the sounds start (App listens), and a welcome the first time each visit to town.
      const p = api.player();
      const inNow = inGardenPx(p.x, p.y);
      if (inNow !== inside) {
        inside = inNow;
        bus.emit('in-garden', inNow);
        if (inNow && !api.sitting() && !welcomed) {
          welcomed = true;
          const taken = peers.getState().list.filter((q) => q.pose?.sitting && peerInGarden(q.pose)).length;
          const free = Math.max(0, GARDEN_SEATS.length + RUG_SEATS - taken);
          const gold = l === 'morning' || l === 'day' ? ' · golden hour at 4 pm' : '';
          bus.emit('toast', `Study Garden · ${free ? `${free} seat${free === 1 ? '' : 's'} free` : 'every seat taken: the grass is free'} · ${SOUNDS[l]}${gold}`);
        }
      }
      updateSeats(now);
      updateFlies(now);
    },
  };
}
