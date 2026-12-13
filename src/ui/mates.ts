import { whereAmI } from '../game/events';
import { chairY, TOWN_DESKS } from '../game/world/townLibrary';
import { live } from '../net/townLive';
import { townsEnabled } from '../net/town';
import type { Peer } from '../net/peers';

/**
 * Who I am studying with right now. In the town library: the people seated at my table. Elsewhere in a town: anyone
 * seated within a few steps of me. On the island: my partner, wherever they study.
 */
export function matesOf(list: Peer[]): Peer[] {
  if (!townsEnabled) return list.filter((p) => !!p.pose);
  const scene = whereAmI.scene === 'visit' ? 'house' : whereAmI.scene;
  const desk = live.getState().desk;
  if (scene === 'library' && desk !== null && TOWN_DESKS[desk]) {
    const table = TOWN_DESKS[desk].table;
    return list.filter((p) => {
      const pose = p.pose;
      if (!pose?.sitting || pose.scene !== 'library') return false;
      return TOWN_DESKS.some((d) => d.table === table && Math.abs(pose.x - d.x) < 8 && Math.abs(pose.y - chairY(d)) < 6);
    });
  }
  return list.filter((p) => p.pose?.sitting && p.pose.scene === scene && Math.hypot(p.pose.x - whereAmI.x, p.pose.y - whereAmI.y) < 64);
}
