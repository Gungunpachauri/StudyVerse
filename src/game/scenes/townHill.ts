import Phaser from 'phaser';
import { hint } from '../hints';
import { TILE } from '../../config';
import { bus } from '../events';
import { gameStore } from '../../store/store';
import { skyPhase } from '../sky';
import { live, SKY_GOAL, type Star } from '../../net/townLive';
import { FARM } from '../world/townMap';
import type { SeatPose } from '../../logic/people';
import type { Interactable } from './WorldScene';
import { BEANBAG_COLOURS, HILL } from '../art/hill';
import { starSize, starSpot } from '../../logic/stars';
import type { CornerApi } from './townCorners';

// Board M, "Starwatch Hill": the pen behind the Study Hub is gone. In its place a low grassy hill with a telescope, a
// sundial, a sky board, blankets and beanbags. Every focus session anyone in town finishes today is a star in tonight's
// sky over the hill; by day the board shows last night's.

const toast = (t: string) => bus.emit('toast', t);
/** The top of the hill (px): the middle of the old pen and the meadow round it. */
export const HILL_PX = { x: (FARM.x + FARM.w / 2) * TILE, y: (FARM.y + 2) * TILE };
const { x: HX, y: HY } = HILL_PX;

/** Places to sit on the hill, in tidy rows under the telescope: three blankets for two across the middle and four
 *  beanbags below them, all like benches. */
const BLANKETS: { x: number; y: number; frame: number }[] = [-1, 0, 1].map((i) => ({ x: HX - 15 + i * 44, y: HY - 6, frame: i + 1 }));
const BEANBAGS: { x: number; y: number }[] = [-3, -1, 1, 3].map((i) => ({ x: HX + i * 22, y: HY + 34 }));

export function buildHill(api: CornerApi): { its: Interactable[]; update: (dt: number) => void } {
  const { scene } = api;
  const its: Interactable[] = [];
  scene.add.image(HX - HILL.rx, HY - HILL.ry, 'hill').setOrigin(0).setDepth(-9);
  // Stone steps up from the Hub's back door.
  for (const y of [HY + 33, HY + 40]) scene.add.image(HX, y, 'stone-step').setOrigin(0.5, 0).setDepth(-8.5);

  const seat = (x: number, y: number, pose: SeatPose, label: string, by: string) =>
    its.push({
      x,
      y: y - 14,
      r: 10,
      label,
      seat: true,
      act: () => {
        if (api.partnerAt(x, y, 5, 5)) return toast(`That ${by} is taken. There are more round the hill.`);
        api.sitOn(x, y, pose, y + 2, x, y - 14);
        if (gameStore.getState().active) return;
        const night = skyPhase(gameStore.getState().settings.sky) !== 'day';
        toast(night ? 'You lean back and look up. Every star is a session someone in town finished today.' : `A quiet spot for a break. To study up here, ${hint.study}.`);
      },
    });
  for (const b of BLANKETS) {
    scene.add.image(b.x, b.y, 'hill-blanket', b.frame).setOrigin(0).setDepth(-4);
    for (const dx of [8, 22]) seat(b.x + dx, b.y + 17, 'front', 'Sit on the blanket', 'place on the blanket');
  }
  BEANBAGS.forEach((b, i) => {
    scene.add.image(b.x, b.y, 'beanbag', i % BEANBAG_COLOURS.length).setOrigin(0.5, 1).setDepth(b.y - 6);
    seat(b.x, b.y - 2, 'front', 'Sink into the beanbag', 'beanbag');
  });

  // The telescope at the top, the sundial and the sky board.
  const scope = { x: HX, y: HY - 16 };
  scene.add.image(scope.x, scope.y, 'telescope').setOrigin(0.5, 1).setDepth(scope.y);
  api.block(scope.x - 6, scope.y - 6, 12, 6);
  its.push({
    x: scope.x - 12,
    y: scope.y + 2,
    r: 13,
    label: 'Look through the telescope',
    act: () => {
      if (skyPhase(gameStore.getState().settings.sky) === 'day') {
        const n = live.getState().stars.length;
        return toast(`The sky is too bright yet. ${n ? `${n} star${n === 1 ? ' is' : 's are'} waiting for tonight.` : 'The stars come out at dusk.'}`);
      }
      bus.emit('open-sky', 'tonight');
    },
  });
  const dial = { x: HX - 50, y: HY - 18 };
  scene.add.image(dial.x, dial.y, 'sundial').setOrigin(0.5, 1).setDepth(dial.y);
  api.block(dial.x - 5, dial.y - 6, 10, 6);
  its.push({
    x: dial.x,
    y: dial.y + 6,
    r: 12,
    get label() {
      return `Sundial · ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
    },
    act: () => {
      const n = live.getState().stars.length;
      toast(
        `${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Today so far: ${n} star${n === 1 ? '' : 's'} waiting for tonight. Each finished focus session adds one, from anywhere in town.`,
      );
    },
  });
  const board = { x: HX + 50, y: HY - 14 };
  scene.add.image(board.x, board.y, 'sky-board').setOrigin(0.5, 1).setDepth(board.y);
  api.block(board.x - 14, board.y - 4, 28, 4);
  its.push({ x: board.x, y: board.y + 8, r: 13, label: "Look at Last Night's Stars", act: () => bus.emit('open-sky', 'last') });

  // Tonight's sky: a star for each session, joined into each person's own little constellation.
  const SKY = { x: HX - 112, y: HY - 96, w: 224, h: 104 };
  const sky = scene.add.container(0, 0).setDepth(9002).setVisible(false);
  const lines = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  sky.add(lines);
  let drawn = '';
  const imgs: Phaser.GameObjects.Image[] = [];
  const drawSky = () => {
    const blocked = live.getState().blocked;
    const stars = live.getState().stars.filter((s) => !blocked.includes(s.uid));
    const key = stars.map((s) => s.id).join();
    if (key === drawn) return;
    drawn = key;
    for (const img of imgs.splice(0)) img.destroy();
    lines.clear();
    const order = [...new Set(stars.map((s) => s.uid))];
    const byUid = new Map<string, Star[]>();
    for (const s of stars) byUid.set(s.uid, [...(byUid.get(s.uid) ?? []), s]);
    lines.lineStyle(1, 0x8a9ad0, 0.16);
    for (const mine of byUid.values()) {
      const pts = mine.map((s) => starSpot(s, SKY.w, SKY.h, order.indexOf(s.uid), order.length));
      for (let i = 1; i < pts.length; i++) lines.lineBetween(SKY.x + pts[i - 1].x, SKY.y + pts[i - 1].y, SKY.x + pts[i].x, SKY.y + pts[i].y);
    }
    for (const s of stars) {
      const p = starSpot(s, SKY.w, SKY.h, order.indexOf(s.uid), order.length);
      const img = scene.add.image(SKY.x + p.x, SKY.y + p.y, 'star', starSize(s.min)).setBlendMode(Phaser.BlendModes.ADD);
      sky.add(img);
      imgs.push(img);
      scene.tweens.add({ targets: img, alpha: 0.55, duration: 900 + Math.random() * 1600, yoyo: true, repeat: -1, delay: Math.random() * 1500 });
    }
  };
  drawSky();
  api.onCleanup(live.subscribe((s, p) => (s.stars !== p.stars || s.blocked !== p.blocked) && drawSky()));

  // On a day the town passes its goal, shooting stars cross the hill after dusk.
  const shoot = () => {
    const x = SKY.x + Math.random() * SKY.w * 0.6;
    const y = SKY.y + Math.random() * 30;
    const s = scene.add.rectangle(x, y, 10, 1, 0xfff6c8).setDepth(9003).setBlendMode(Phaser.BlendModes.ADD).setAngle(22);
    scene.tweens.add({ targets: s, x: x + 90, y: y + 36, alpha: 0, duration: 900, ease: 'Sine.easeIn', onComplete: () => s.destroy() });
  };

  let check = 0;
  let next = 6;
  return {
    its,
    update: (dt) => {
      check -= dt;
      if (check <= 0) {
        check = 1;
        sky.setVisible(skyPhase(gameStore.getState().settings.sky) !== 'day');
      }
      if (!sky.visible || live.getState().stars.length < SKY_GOAL) return;
      next -= dt;
      if (next > 0) return;
      next = 25 + Math.random() * 25;
      shoot();
    },
  };
}
