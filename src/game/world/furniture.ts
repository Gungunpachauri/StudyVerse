import type Phaser from 'phaser';
import type { RoomItem } from '../art/generate';
import type { SeatPose } from '../../logic/people';

/**
 * A piece of furniture in a room: drawn from its top-left corner (px) and sorted by its bottom edge, so people
 * walk in front of and behind it. `depth` overrides that (rugs lie under everything, pictures hang on the wall);
 * `block` is the part you cannot walk through (x, y, w, h).
 */
export interface Piece {
  item: RoomItem;
  x: number;
  y: number;
  depth?: number;
  block?: [number, number, number, number];
}

export const RUG = -5;
export const ON_WALL = -8;

export function placeFurniture(scene: Phaser.Scene, pieces: Piece[], block: (x: number, y: number, w: number, h: number) => void) {
  for (const f of pieces) {
    const img = scene.add.image(f.x, f.y, 'room-items', f.item).setOrigin(0);
    if (f.depth !== undefined) img.setDepth(f.depth);
    else seatCover(scene, img);
    if (f.block) block(...f.block);
  }
}

/**
 * Sets a floor piece's depth (its bottom edge). A seat with a front gets that front drawn a second time on top, so
 * someone sitting in it (drawn between the two) sinks in. Returns the cover, to destroy with the piece.
 */
export function seatCover(scene: Phaser.Scene, img: Phaser.GameObjects.Image): Phaser.GameObjects.Image | null {
  const bottom = img.y + img.height;
  const cover = SEATS[img.frame.name as RoomItem]?.cover;
  if (cover === undefined) {
    img.setDepth(bottom);
    return null;
  }
  img.setDepth(bottom - 1);
  return scene.add.image(img.x, img.y, 'room-items', img.frame.name).setOrigin(0).setCrop(0, cover, img.width, img.height - cover).setDepth(bottom);
}

/** The depth for someone sitting on a piece whose bottom edge is at `bottom`. */
export const sitDepth = (item: RoomItem, bottom: number) => (SEATS[item]?.cover !== undefined ? bottom - 0.5 : bottom + 1);

/** Where someone sits on a piece: their feet, relative to the piece's top-left (px). */
export interface SeatSpot {
  dx: number;
  dy: number;
}

/** Furniture you can sit on (or lie in): the pose, and one spot per person. */
export const SEATS: Partial<Record<RoomItem, { pose: SeatPose; spots: SeatSpot[]; label: string; cover?: number; from?: SeatSpot }>> = {
  // Side sofas in the living room: sofaL has its back on the left, so you sit facing right.
  sofaL: { pose: 'sofaR', label: 'Sit on the sofa', spots: [{ dx: 16, dy: 21 }, { dx: 16, dy: 48 }] },
  sofaR: { pose: 'sofaL', label: 'Sit on the sofa', spots: [{ dx: 15, dy: 21 }, { dx: 15, dy: 48 }] },
  // Front-facing seats: rows from `cover` down (the seat front and arms) are drawn again over the sitter.
  sofa: { pose: 'front', label: 'Sit on the sofa', cover: 23, spots: [{ dx: 15, dy: 25 }, { dx: 33, dy: 25 }] },
  sofaGrey: { pose: 'front', label: 'Sit on the sofa', cover: 23, spots: [{ dx: 15, dy: 25 }, { dx: 33, dy: 25 }] },
  armchair: { pose: 'front', label: 'Sit in the armchair', cover: 23, spots: [{ dx: 16, dy: 27 }] },
  armchairGrey: { pose: 'front', label: 'Sit in the armchair', cover: 23, spots: [{ dx: 16, dy: 27 }] },
  stool: { pose: 'front', label: 'Sit on the stool', spots: [{ dx: 8, dy: 14 }] },
  stoolR: { pose: 'chairR', label: 'Sit on the stool', spots: [{ dx: 16, dy: 14 }] },
  stoolL: { pose: 'chairL', label: 'Sit on the stool', spots: [{ dx: 0, dy: 14 }] },
  blueArmchair: { pose: 'front', label: 'Sit in the armchair', cover: 18, spots: [{ dx: 12, dy: 25 }] },
  // Side chairs: the 32px-wide frame is placed so the sitter's back rests on the chair back.
  chairRight: { pose: 'chairR', label: 'Sit at the table', spots: [{ dx: 13, dy: 26 }] },
  chairLeft: { pose: 'chairL', label: 'Sit at the table', spots: [{ dx: 3, dy: 26 }] },
  // The top chair at a table is reached from behind (`from`, where you stand to sit and to get up).
  chairDown: { pose: 'front', label: 'Sit at the table', spots: [{ dx: 8, dy: 22 }], from: { dx: 8, dy: -2 } },
  roseSofaL: { pose: 'sofaR', label: 'Sit on the sofa', spots: [{ dx: 16, dy: 21 }, { dx: 16, dy: 48 }] },
  roseSofaR: { pose: 'sofaL', label: 'Sit on the sofa', spots: [{ dx: 15, dy: 21 }, { dx: 15, dy: 48 }] },
  roseChairRight: { pose: 'chairR', label: 'Sit at the table', spots: [{ dx: 13, dy: 26 }] },
  roseChairLeft: { pose: 'chairL', label: 'Sit at the table', spots: [{ dx: 3, dy: 26 }] },
  roseChairDown: { pose: 'front', label: 'Sit at the table', spots: [{ dx: 8, dy: 22 }], from: { dx: 8, dy: -2 } },
  sunChairRight: { pose: 'chairR', label: 'Sit at the table', spots: [{ dx: 13, dy: 26 }] },
  sunChairLeft: { pose: 'chairL', label: 'Sit at the table', spots: [{ dx: 3, dy: 26 }] },
  sunChairDown: { pose: 'front', label: 'Sit at the table', spots: [{ dx: 8, dy: 22 }], from: { dx: 8, dy: -2 } },
  lilacChairRight: { pose: 'chairR', label: 'Sit at the desk', spots: [{ dx: 13, dy: 26 }] },
  lilacChairLeft: { pose: 'chairL', label: 'Sit at the desk', spots: [{ dx: 3, dy: 26 }] },
  sageChairRight: { pose: 'chairR', label: 'Sit at the long table', spots: [{ dx: 13, dy: 26 }] },
  sageChairLeft: { pose: 'chairL', label: 'Sit at the long table', spots: [{ dx: 3, dy: 26 }] },
  sageChairDown: { pose: 'front', label: 'Sit at the long table', spots: [{ dx: 8, dy: 22 }], from: { dx: 8, dy: -2 } },
  // Café booths: the high-backed bench faces you (its seat front is drawn over the sitters' legs); the one facing
  // it is seen from behind, its back drawn over the sitters.
  boothBench: { pose: 'front', label: 'Slide into the booth', cover: 17, spots: [{ dx: 10, dy: 20 }, { dx: 26, dy: 20 }], from: { dx: 46, dy: 18 } },
  boothBenchBack: { pose: 'desk', label: 'Slide into the booth', cover: 5, spots: [{ dx: 10, dy: 10 }, { dx: 26, dy: 10 }], from: { dx: 18, dy: 24 } },
  // A study carrel: a desk between frosted partitions, your back to the room.
  carrel: { pose: 'desk', label: 'Sit in the study nook', spots: [{ dx: 16, dy: 44 }] },
  // A desk you sit at with your back to the room (its chair is drawn over you).
  studyDesk: { pose: 'desk', label: 'Sit at the desk', spots: [{ dx: 16, dy: 29 }] },
  // Two pillows: heads on the pillows, the duvet drawn over the rest.
  bed: { pose: 'lie', label: 'Lie down in bed', spots: [{ dx: 14, dy: 21 }, { dx: 34, dy: 21 }] },
};
