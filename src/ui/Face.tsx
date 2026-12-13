import { useEffect, useRef } from 'react';
import { lookName, PERSON, personFrames, type Look } from '../logic/people';
import { composeLpc, composePerson, loadBase, loadImage, lpcUrl } from '../game/art/personSheet';
import { LPC_PEOPLE, PERSON_K } from '../game/art/people';

const ROOT = import.meta.env.BASE_URL;
const sheets = new Map<string, Promise<HTMLCanvasElement>>();
/** The look's recoloured sheet, built once and shared by every face on screen. */
function sheetFor(look: Look): Promise<HTMLCanvasElement> {
  const k = lookName(look);
  let p = sheets.get(k);
  if (!p) {
    p = LPC_PEOPLE ? loadImage(lpcUrl(ROOT, look)).then((img) => composeLpc(img, look)) : loadBase(ROOT, look).then((src) => composePerson(src, look));
    sheets.set(k, p);
  }
  return p;
}

/** A portrait: the head and shoulders of the same sprite the world draws (never a separate illustration). */
export function Face({ look, size = 48, className }: { look: Look; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    sheetFor(look)
      .then((sheet) => {
        const c = ref.current;
        if (!alive || !c) return;
        const f = personFrames('idle', 'down')[0];
        const K = PERSON_K;
        // The top 16 px of the body below the empty space: the head and shoulders.
        const h = 16;
        const ctx = c.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.drawImage(sheet, (f % PERSON.cols) * PERSON.w * K, (Math.floor(f / PERSON.cols) * PERSON.h + PERSON.top - 1) * K, PERSON.w * K, h * K, 0, 0, c.width, c.height);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [look]);
  return <canvas ref={ref} className={`face${className ? ` ${className}` : ''}`} width={size} height={size} aria-hidden="true" />;
}
