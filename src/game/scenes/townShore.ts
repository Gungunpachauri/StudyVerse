import Phaser from 'phaser';
import { hint } from '../hints';
import { TILE, TIME_SCALE } from '../../config';
import { bus } from '../events';
import { gameStore } from '../../store/store';
import { activeMinutes } from '../../logic/time';
import { peers, type Peer } from '../../net/peers';
import { campfireState, groupEnd, joinGroup, live, myUid, startTable, type FireState, type GroupSession } from '../../net/townLive';
import { CAMPFIRE_PX, DOCK_X, inIslet, ISLET, ISLET_JETTY, ISLET_TABLE } from '../world/townMap';
import type { SeatPose } from '../../logic/people';
import type { Interactable } from './WorldScene';
import { CLEARING } from '../art/corners';
import { firstName, type CornerApi } from './townCorners';

// Board L, "The shore: Campfire Night and the Islet": the circle round the fire pit, the paper lanterns on the water,
// and the Islet for two, reached by rowboat from the boat dock.

const toast = (t: string) => bus.emit('toast', t);
const T = TILE;
const { x: FX, y: FY } = CAMPFIRE_PX;

/** The circle's eight places, as the board draws them: two on each log (north and south), a stump each side and one
 *  at each lower corner, all facing the fire. A stump's seat is its sitter's feet; the stump is drawn just below. */
export const CIRCLE: { x: number; y: number; pose: SeatPose; standX: number; standY: number; log: boolean }[] = [
  ...[-8, 8].map((dx) => ({ x: FX + dx, y: FY - 18, pose: 'front' as const, standX: FX + dx, standY: FY - 33, log: true })),
  ...[-8, 8].map((dx) => ({ x: FX + dx, y: FY + 35, pose: 'desk' as const, standX: FX + dx, standY: FY + 47, log: true })),
  { x: FX - 40, y: FY + 11, pose: 'chairR', standX: FX - 55, standY: FY + 11, log: false },
  { x: FX + 42, y: FY + 11, pose: 'chairL', standX: FX + 57, standY: FY + 11, log: false },
  { x: FX - 36, y: FY + 35, pose: 'desk', standX: FX - 38, standY: FY + 47, log: false },
  { x: FX + 38, y: FY + 35, pose: 'desk', standX: FX + 40, standY: FY + 47, log: false },
];
/** Someone (by their feet) is sitting round the fire. */
export const inCircle = (x: number, y: number) => Math.hypot((x - FX) / 50, (y - FY - 6) / 34) < 1.15;
/** Someone (by their feet, in px) is on the Islet. */
export const onIslet = (x: number, y: number) => inIslet(Math.floor(x / T), Math.floor((y - 2) / T));
const peerOnIslet = (p: Peer) => !!p.pose && p.pose.scene === 'island' && onIslet(p.pose.x, p.pose.y);

/** The round (study) part of the night: from the start to the end; the 5 minutes before it are for sitting down. */
export const quietRound = (g: GroupSession | null, now = Date.now()) => !!g && g.at <= now && now < groupEnd(g);

export function buildShore(api: CornerApi): { its: Interactable[]; update: (dt: number) => void } {
  const its: Interactable[] = [];
  const updates = [circle(api, its), lanterns(api), islet(api, its)];
  return { its, update: (dt) => updates.forEach((u) => u(dt)) };
}

// ---------------- the circle ----------------

function circle(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  // The trodden clearing, the fire pit in a ring of stones, two logs and four stumps.
  scene.add.image(FX - CLEARING.cx, FY + 1 - CLEARING.cy, 'fire-clearing').setOrigin(0).setDepth(-9);
  const fire = scene.add.image(FX, FY + 12, 'campfire', 0).setOrigin(0.5, 1).setDepth(FY + 12);
  api.block(FX - 14, FY, 28, 10);
  const glow = api.addLight(FX, FY - 4, 150, 0.75);
  for (const bottom of [FY - 16, FY + 36]) {
    scene.add.image(FX, bottom, 'log-seat').setOrigin(0.5, 1).setDepth(bottom - 3);
    api.block(FX - 17, bottom - 9, 34, 7);
  }
  for (const s of CIRCLE.filter((c) => !c.log)) {
    scene.add.image(s.x, s.y + 1, 'stump-seat').setOrigin(0.5, 1).setDepth(s.y - 2);
    api.block(s.x - 6, s.y - 7, 12, 6);
  }
  // Lanterns on poles either side of the lane down from the lower street.
  for (const dx of [-26, 26]) {
    scene.add.image(FX + dx, FY - 37, 'lamp', 0).setOrigin(0.5, 1).setDepth(FY - 37);
    api.block(FX + dx - 3, FY - 41, 6, 4);
    api.addLight(FX + dx, FY - 62, 56, 0.6);
  }
  // The sign for tonight, to the right of the lane.
  const sign = { x: FX + 38, y: FY - 37 };
  scene.add.image(sign.x, sign.y, 'fire-sign').setOrigin(0, 1).setDepth(sign.y);
  api.block(sign.x + 5, sign.y - 4, 34, 4);
  its.push({ x: sign.x + 22, y: sign.y + 8, r: 15, label: 'Read the Ember Circle board', act: () => bus.emit('open-campfire') });

  let state: FireState = 'cold';
  let current: GroupSession | null = null;
  const sit = (i: number) => {
    // Find a free place, starting with the one chosen.
    let k = i;
    for (let t = 0; t < CIRCLE.length && api.partnerAt(CIRCLE[k].x, CIRCLE[k].y, 5, 5); t++) k = (k + 1) % CIRCLE.length;
    const s = CIRCLE[k];
    if (api.partnerAt(s.x, s.y, 5, 5)) return toast('Every place round the fire is taken.');
    const g = state === 'lit' || state === 'break' ? current : null;
    if (g) {
      const me = myUid();
      const going = g.going.includes(me);
      const seats = g.seats ?? 8;
      // Places are kept for the people going; anyone else may join while there is room.
      if (!going && g.going.length >= seats) return toast(`Campfire Night is full (${seats} of ${seats}). There's room on the benches of Blossom Walk.`);
      if (!going && me) joinGroup(g.id, true).catch(() => {});
      api.sitOn(s.x, s.y, s.pose, s.y + 2, s.standX, s.standY);
      live.setState({ campfire: g.id });
      if (gameStore.getState().active) return;
      if (state === 'break') return toast('The round is over: this is the break round. Chat is back.');
      const left = Math.max(1, Math.ceil((groupEnd(g) - Date.now()) / 60000));
      return toast(
        `${going ? '' : 'You joined the circle. '}"${g.title}": ${Date.now() < g.at ? `starts at ${new Date(g.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : `${left} min left`}. Press F to focus with everyone.`,
      );
    }
    // By day the circle is like any bench: sit and study on your own.
    api.sitOn(s.x, s.y, s.pose, s.y + 2, s.standX, s.standY);
    if (!gameStore.getState().active) toast(`The fire pit is cold, but the logs are as good as any bench. To study here, ${hint.study}.`);
  };
  CIRCLE.forEach((s, i) =>
    its.push({ x: s.standX, y: s.standY, r: 11, label: s.log ? 'Sit on the log' : 'Sit on the stump', seat: true, act: () => sit(i) }),
  );
  its.push({
    x: FX,
    y: FY + 16,
    r: 12,
    label: 'Gather round for the break',
    when: () => state === 'break' || state === 'embers',
    act: () => bus.emit('open-fire-break'),
  });

  // A session started in the circle during a night counts as a campfire session, with the others' names.
  api.onCleanup(
    gameStore.subscribe((s, prev) => {
      if (!s.active || prev.active) return;
      const id = live.getState().campfire;
      if (!id || !current) return;
      const names = current.going.filter((u) => u !== myUid()).map((u) => firstName(live.getState().people[u]?.name ?? 'a neighbour'));
      gameStore.getState().tagActive({ place: 'campfire', seat: id, with: names });
    }),
  );

  // The signal: a spark that climbs high above the town when the fire lights.
  const signal = () => {
    for (let i = 0; i < 14; i++)
      scene.time.delayedCall(i * 90, () => {
        const s = scene.add.circle(FX + (Math.random() - 0.5) * 4, FY - 6, 2, 0xffd27a).setDepth(3000).setBlendMode(Phaser.BlendModes.ADD);
        scene.tweens.add({ targets: s, y: FY - 260 - Math.random() * 60, x: s.x + (Math.random() - 0.5) * 30, alpha: 0, scale: 0.4, duration: 2600, ease: 'Sine.easeOut', onComplete: () => s.destroy() });
      });
    const flash = api.addLight(FX, FY - 200, 160, 0.9);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 3000, onComplete: () => flash.destroy() });
  };

  let frame = 1;
  let flick = 0;
  let spark = 0;
  let check = 0;
  let seen = false;
  return (dt: number) => {
    check -= dt;
    if (check <= 0) {
      check = 1;
      const was = state;
      ({ g: current, state } = campfireState(live.getState().groups));
      if (seen && was === 'cold' && state === 'lit') signal();
      seen = true;
      const p = api.player();
      const sittingHere = api.sitting() && inCircle(p.x, p.y);
      if (live.getState().campfire && (!sittingHere || !current)) live.setState({ campfire: null });
      const quiet = sittingHere && quietRound(current);
      if (live.getState().fireQuiet !== quiet) live.setState({ fireQuiet: quiet });
      if (was === 'lit' && state === 'break' && sittingHere) {
        toast('Time! The break round begins: chat is back, and there are marshmallows.');
        bus.emit('open-fire-break');
      }
      glow.setVisible(state !== 'cold');
      glow.setAlpha(state === 'embers' ? 0.35 : 0.75);
    }
    if (state === 'cold') return void fire.setFrame(0);
    if (state === 'embers') return void fire.setFrame(4);
    // Brighter, with sparks rising faster, the more people are focusing round it.
    const focusing =
      peers.getState().list.filter((q) => q.pose?.focus && q.pose.scene === 'island' && inCircle(q.pose.x, q.pose.y)).length +
      (live.getState().campfire && gameStore.getState().active ? 1 : 0);
    glow.setDisplaySize(150 + Math.min(8, focusing) * 14, 150 + Math.min(8, focusing) * 14);
    flick -= dt;
    spark -= dt;
    if (flick <= 0) {
      flick = 0.14;
      frame = (frame % 3) + 1;
      fire.setFrame(frame);
    }
    if (spark <= 0) {
      spark = Math.max(0.15, 0.6 - focusing * 0.06) + Math.random() * 0.4;
      api.sparkle(FX - 3 + Math.random() * 6, FY - 6, 0xffc070, 28);
    }
  };
}

// ---------------- the paper lanterns ----------------

/** Where a lantern settles: on the water round the Islet, spread by whose it is. */
function restingPlace(uid: string, i: number, isLand: (x: number, y: number) => boolean) {
  let h = 7;
  for (const c of uid) h = (h * 31 + c.charCodeAt(0)) % 100003;
  for (let t = 0; t < 12; t++) {
    const a = ((h % 360) + t * 47 + i * 29) * (Math.PI / 180);
    const r = 1.6 + ((h >> 3) % 7) / 4 + t * 0.15;
    const x = (ISLET.cx + Math.cos(a) * (ISLET.rx + r)) * T;
    const y = (ISLET.cy + Math.sin(a) * (ISLET.ry + r * 0.8)) * T;
    if (!isLand(Math.floor(x / T), Math.floor(y / T))) return { x, y };
  }
  return { x: (ISLET.cx + 5) * T, y: (ISLET.cy - 2) * T };
}

function lanterns(api: CornerApi) {
  const { scene } = api;
  const drawn = new Map<string, { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image }>();
  const draw = () => {
    const list = live.getState().lanterns.filter((l) => !live.getState().blocked.includes(l.uid));
    for (const [uid, d] of drawn)
      if (!list.some((l) => l.uid === uid)) {
        d.img.destroy();
        d.glow.destroy();
        drawn.delete(uid);
      }
    list.forEach((l, i) => {
      if (drawn.has(l.uid)) return;
      const to = restingPlace(l.uid, i, api.isLand);
      const fresh = Date.now() - l.at < 60_000;
      const img = scene.add
        .image(fresh ? FX : to.x, fresh ? FY - 10 : to.y, 'paper-lantern', l.color)
        .setOrigin(0.5, 1)
        .setDepth(fresh ? 3000 : -7.4);
      const glow = api.addLight(img.x, img.y - 6, 26, 0.8);
      drawn.set(l.uid, { img, glow });
      const bob = () => scene.tweens.add({ targets: img, y: to.y + 1.5, duration: 1400 + Math.random() * 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      if (!fresh) return bob();
      // Just sent: it rises from the fire, drifts over the shore and settles on the water.
      scene.tweens.chain({
        targets: img,
        tweens: [
          { y: FY - 46, duration: 1800, ease: 'Sine.easeOut' },
          { x: to.x, y: to.y, duration: 7000, ease: 'Sine.easeInOut', onComplete: () => img.setDepth(-7.4) },
        ],
        onComplete: bob,
      });
    });
  };
  draw();
  api.onCleanup(live.subscribe((s, p) => (s.lanterns !== p.lanterns || s.blocked !== p.blocked) && draw()));
  return () => {
    for (const d of drawn.values()) d.glow.setPosition(d.img.x, d.img.y - 6);
  };
}

// ---------------- the Islet ----------------

function islet(api: CornerApi, its: Interactable[]) {
  const { scene } = api;
  // The jetty on the Islet's west side, facing the dock: you land here.
  const lx = ISLET_JETTY.x * T + 16;
  const ly = ISLET_JETTY.y * T + 9;
  for (const x of [ISLET_JETTY.x, ISLET_JETTY.x + 1]) scene.add.image(x * T, ISLET_JETTY.y * T, 'bridge', 1).setOrigin(0).setDepth(-8);
  scene.add.rectangle(ISLET_JETTY.x * T + 1, ISLET_JETTY.y * T + 14, 2, 5, 0x754c60).setDepth(ISLET_JETTY.y * T + 16);
  // The blossom tree, a bush, the lamp by the jetty and a blanket for two.
  const cx = ISLET.cx * T;
  const cy = ISLET.cy * T;
  const treeX = cx + 34;
  const treeY = cy - 2;
  scene.add.image(treeX, treeY, 'tree-blossom').setOrigin(0.5, 1).setDepth(treeY);
  api.block(treeX - 4, treeY - 6, 8, 6);
  scene.add.image(cx + 54, cy + 22, 'bush', 1).setOrigin(0.5, 1).setDepth(cy + 22);
  for (const [fx, fy, f] of [[-30, 14, 2], [8, 22, 5], [40, 8, 0]]) scene.add.image(cx + fx, cy + fy, 'flower', f).setDepth(-5);
  const lampX = cx - 46;
  const lampY = cy + 4;
  scene.add.image(lampX, lampY, 'lamp', 0).setOrigin(0.5, 1).setDepth(lampY);
  api.block(lampX - 3, lampY - 5, 6, 5);
  const lampGlow = api.addLight(lampX, lampY - 22, 70, 0.8);
  const blanketX = cx - 28;
  const blanketY = cy - 6;
  scene.add.image(blanketX, blanketY, 'picnic').setOrigin(0).setDepth(-4);
  // The two seats on the blanket, looking out to sea.
  const seats = [blanketX + 10, blanketX + 26].map((x) => ({ x, y: blanketY + 22 }));
  seats.forEach((s, i) =>
    its.push({
      x: s.x,
      y: s.y - 14,
      r: 12,
      label: 'Sit on the blanket',
      seat: true,
      when: () => onIslet(api.player().x, api.player().y) && !rowing,
      act: () => {
        const k = api.partnerAt(s.x, s.y, 5, 5) ? 1 - i : i;
        const at = seats[k];
        if (api.partnerAt(at.x, at.y, 5, 5)) return toast('Both places on the blanket are taken.');
        api.sitOn(at.x, at.y, 'front', at.y + 1, at.x, at.y - 14);
        live.setState({ islet: true });
        if (!gameStore.getState().active) toast(`Just the two of you, the lanterns and the water. To study together on one timer, ${hint.study}.`);
      },
    }),
  );
  // The first to start a session on the blanket starts the Islet's shared timer; the other joins it.
  api.onCleanup(
    gameStore.subscribe((s, prev) => {
      if (!s.active || prev.active || !live.getState().islet) return;
      const left = (s.active.plannedMin - activeMinutes(s.active, Date.now(), TIME_SCALE)) * (60000 / TIME_SCALE);
      startTable(ISLET_TABLE, Date.now() + left);
      gameStore.getState().tagActive({ place: 'islet' });
    }),
  );

  // The boats: one tied at the dock, one at the Islet while anyone is out there.
  const dockEnd = { x: DOCK_X * T + 16, y: (api.dock.y1 + 1) * T - 2 };
  const dockBoat = scene.add.image(DOCK_X * T + 41, (api.dock.y1 - 0.5) * T, 'rowboat').setAngle(90).setDepth(-7.5);
  const isletBoat = scene.add.image(ISLET_JETTY.x * T - 15, ly + 1, 'rowboat').setDepth(-7.5).setVisible(false);
  let rowing = false;
  const nearIslet = () => {
    const p = api.player();
    return onIslet(p.x, p.y) || (Math.abs(p.x - lx) < 26 && Math.abs(p.y - ly) < 16);
  };
  const outThere = () => peers.getState().list.filter(peerOnIslet);
  const onDock = () =>
    peers.getState().list.filter((p) => p.pose?.scene === 'island' && Math.abs(p.pose.x - dockEnd.x) < 20 && p.pose.y > (api.dock.y0 - 1) * T && p.pose.y < dockEnd.y + 8);
  const row = (from: { x: number; y: number }, to: { x: number; y: number }, done: () => void) => {
    rowing = true;
    api.freeze(true);
    const p = api.player();
    const boat = scene.add.image(from.x, from.y + 8, 'rowboat').setDepth(from.y + 20);
    p.setPosition(from.x, from.y);
    scene.tweens.add({
      targets: [boat],
      x: to.x,
      y: to.y + 8,
      duration: 3200,
      ease: 'Sine.easeInOut',
      onUpdate: () => p.setPosition(boat.x, boat.y - 8).setDepth(boat.depth + 1),
      onComplete: () => {
        boat.destroy();
        p.setPosition(to.x, to.y);
        rowing = false;
        api.freeze(false);
        done();
      },
    });
  };
  its.push({
    x: dockEnd.x,
    y: dockEnd.y - 8,
    r: 16,
    get label() {
      return outThere().length >= 2 ? 'The Islet is taken' : 'Row out with someone';
    },
    when: () => !rowing && !gameStore.getState().active,
    act: () => {
      const there = outThere().length;
      if (there >= 2) return toast('The lamp on the Islet is lit: someone is out there, and the second boat is tied up at the Islet. Try again later.');
      // For two, on purpose: someone waits on the dock with you, or the one who rowed ahead is out there.
      if (there === 0 && onDock().length === 0) return toast('Rowing out takes two. Ask someone to meet you here at the end of the dock, then row out together.');
      row({ x: dockEnd.x, y: dockEnd.y + 4 }, { x: lx, y: ly }, () => toast('You rowed out to the Islet. Row back from the little jetty whenever you like.'));
    },
  });
  its.push({
    x: lx,
    y: ly,
    r: 14,
    label: 'Row back to the dock',
    when: () => !rowing && nearIslet() && !gameStore.getState().active,
    act: () => {
      live.setState({ islet: false });
      row({ x: lx, y: ly }, { x: dockEnd.x, y: dockEnd.y - 6 }, () => {});
    },
  });

  let check = 0;
  return (dt: number) => {
    check -= dt;
    if (check > 0) return;
    check = 0.5;
    const meThere = nearIslet() && !rowing;
    if (live.getState().islet && !(meThere && api.sitting())) live.setState({ islet: false });
    const out = outThere().length + (meThere ? 1 : 0);
    lampGlow.setVisible(out > 0);
    isletBoat.setVisible(out > 0);
    dockBoat.setVisible(out < 2);
  };
}
