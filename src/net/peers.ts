import { createStore } from 'zustand/vanilla';
import type { Look } from '../logic/people';
import { partnerLook, together, type Pose, type Said } from './together';
import { townsEnabled } from './town';

// The other people drawn in the world right now: the partner on the island, or everyone in the same place in a
// town. The world only reads this list; net/together.ts (island) and net/townLive.ts (towns) fill it.

export interface Peer {
  uid: string;
  name: string;
  look: Look;
  /** Null until their first position arrives. */
  pose: Pose | null;
  /** Their latest chat line (null when muted). */
  say: Said | null;
}

export const peers = createStore<{ list: Peer[] }>(() => ({ list: [] }));

/** Whether someone (other than me) is sitting at this spot in this scene. */
export function someoneSittingAt(scene: string, x: number, y: number, dx = 6, dy = 6): boolean {
  return peers.getState().list.some((p) => !!p.pose?.sitting && p.pose.scene === scene && Math.abs(p.pose.x - x) < dx && Math.abs(p.pose.y - y) < dy);
}

// The island: the partner, while online.
if (!townsEnabled) {
  const fromPartner = () => {
    const p = together.getState().partner;
    peers.setState({ list: p?.online ? [{ uid: p.uid, name: p.name, look: partnerLook(), pose: p.pose, say: p.say }] : [] });
  };
  together.subscribe(fromPartner);
  fromPartner();
}
