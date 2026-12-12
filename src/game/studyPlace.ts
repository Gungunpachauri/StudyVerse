/**
 * Where the current focus session is happening: which scene, and where in it (the seat). Kept in localStorage so a
 * reload mid-session brings you back to the same seat. It is not part of the save: it only says where to sit you.
 */
export interface StudyPlace {
  /** A Phaser scene key: 'Library', 'Cafe', 'Town', 'Island' or 'House'. */
  scene: string;
  x: number;
  y: number;
}

const KEY = 'studyverse-study-place';

export function studyPlace(): StudyPlace {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StudyPlace | null;
    if (p && typeof p.scene === 'string' && typeof p.x === 'number' && typeof p.y === 'number') return p;
  } catch {
    // An old or broken value: fall back to the library.
  }
  return { scene: 'Library', x: 0, y: 0 };
}

export function setStudyPlace(place: StudyPlace) {
  try {
    localStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Private browsing: the session still runs, a reload just opens the library.
  }
}
