import { baseUrls, PERSON, recolorLook, type Look, type SheetName } from '../../logic/people';

// Canvas helpers with no Phaser dependency: used by the scenes and by the React character preview.

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not load ' + url));
    img.src = url;
  });
}

export type BaseSheets = Record<SheetName, CanvasImageSource>;

/** Loads a base character's sheets: idle, run and the two sitting ones. */
export async function loadBase(root: string, l: Look): Promise<BaseSheets> {
  const u = baseUrls(root, l.base);
  const names = Object.keys(u) as SheetName[];
  const imgs = await Promise.all(names.map((n) => loadImage(u[n])));
  return Object.fromEntries(names.map((n, i) => [n, imgs[i]])) as BaseSheets;
}

/** Builds the full sheet (see PERSON for the layout) with the look's colours. */
export function composePerson(src: BaseSheets, look: Look): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PERSON.w * PERSON.cols;
  c.height = PERSON.h * PERSON.rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src.idle, 0, 0);
  ctx.drawImage(src.run, 0, PERSON.h);
  // Sitting: the first idle-up frame lowered 4px, cut above the feet (the chair back covers the legs).
  ctx.drawImage(src.idle, 6 * PERSON.w, 0, PERSON.w, 26, 0, 2 * PERSON.h + 4, PERSON.w, 26);
  // Sitting facing front (the pack has none): each idle-down frame with the body lowered 2px and only the feet
  // kept below it, so the legs look folded. Seats with a front (armchairs, sofas) draw over the lap.
  for (let i = 0; i < 6; i++) {
    const sx = (18 + i) * PERSON.w;
    const dx = (PERSON.front + i - 2 * PERSON.cols) * PERSON.w;
    ctx.drawImage(src.idle, sx, 30, PERSON.w, 2, dx, 2 * PERSON.h + 30, PERSON.w, 2);
    ctx.drawImage(src.idle, sx, 0, PERSON.w, 28, dx, 2 * PERSON.h + 2, PERSON.w, 28);
  }
  // Lying in bed: the first idle-down frame's head and shoulders, at the bottom of the cell (the duvet covers the rest).
  ctx.drawImage(src.idle, 18 * PERSON.w, 9, PERSON.w, 14, (PERSON.lie % PERSON.cols) * PERSON.w, 2 * PERSON.h + 18, PERSON.w, 14);
  // Sitting sideways on a chair, and lounging on a sofa: 32x32 frames.
  ctx.drawImage(src.sit, 0, 3 * PERSON.h);
  ctx.drawImage(src.sit2, 0, 4 * PERSON.h);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  recolorLook(data.data, look);
  ctx.putImageData(data, 0, 0);
  return c;
}
