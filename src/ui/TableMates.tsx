import { useStore } from 'zustand';
import { peers } from '../net/peers';
import { townsEnabled } from '../net/town';
import { firstName, live } from '../net/townLive';
import { chairY, TOWN_DESKS } from '../game/world/townLibrary';

/** Town library: who else is studying at my table right now. */
export function TableMates() {
  const desk = useStore(live, (s) => s.desk);
  const list = useStore(peers, (s) => s.list);
  if (!townsEnabled || desk === null || !TOWN_DESKS[desk]) return null;
  const table = TOWN_DESKS[desk].table;
  const mates = list.filter((p) => {
    const pose = p.pose;
    if (!pose?.sitting || pose.scene !== 'library') return false;
    return TOWN_DESKS.some((d) => d.table === table && Math.abs(pose.x - d.x) < 8 && Math.abs(pose.y - chairY(d)) < 6);
  });
  if (!mates.length) return null;
  return <span className="focus-mates">At your table: {mates.map((p) => firstName(p.name)).join(', ')}</span>;
}
