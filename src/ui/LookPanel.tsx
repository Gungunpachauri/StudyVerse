import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { game } from '../store/store';
import { myLook, together } from '../net/together';
import { town, townsEnabled } from '../net/town';
import { BASE_IDS, BASES, HAIR, HAIR_IDS, PERSON, personFrames, randomLook, swatch, TOP, TOP_IDS, type Dir, type Look } from '../logic/people';
import { composeLpc, composePerson, loadBase, loadImage, lpcUrl } from '../game/art/personSheet';
import { LPC_PEOPLE, PERSON_K } from '../game/art/people';

const ROOT = import.meta.env.BASE_URL;
const TURN: Dir[] = ['down', 'left', 'up', 'right'];

/** The character walking on the spot, turning every couple of seconds. */
function PersonPreview({ look, scale = 5 }: { look: Look; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let sheet: HTMLCanvasElement | null = null;
    let alive = true;
    (LPC_PEOPLE ? loadImage(lpcUrl(ROOT, look)).then((img) => composeLpc(img, look)) : loadBase(ROOT, look).then((src) => composePerson(src, look)))
      .then((built) => alive && (sheet = built))
      .catch(() => {});
    let tick = 0;
    const timer = setInterval(() => {
      const c = ref.current;
      if (!c || !sheet) return;
      const dir = TURN[Math.floor(tick / 24) % TURN.length];
      const frames = personFrames('walk', dir);
      const f = frames[tick % frames.length];
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, c.width, c.height);
      // Skip the empty space above the head.
      const K = PERSON_K;
      const sy = (Math.floor(f / PERSON.cols) * PERSON.h + PERSON.top) * K;
      ctx.drawImage(sheet, (f % PERSON.cols) * PERSON.w * K, sy, PERSON.w * K, (PERSON.h - PERSON.top) * K, 0, 0, PERSON.w * scale, (PERSON.h - PERSON.top) * scale);
      tick++;
    }, 100);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [look, scale]);
  return <canvas ref={ref} className="person-preview" width={PERSON.w * scale} height={(PERSON.h - PERSON.top) * scale} aria-hidden="true" />;
}

export function LookPanel({ onClose }: { onClose: () => void }) {
  const [look, setLook] = useState<Look>(myLook);
  const signedIn = townsEnabled ? !!town.getState().me : !!together.getState().me;
  const set = (patch: Partial<Look>) => setLook((l) => ({ ...l, ...patch }));
  const base = BASES[look.base];

  return (
    <Modal title="Your character" onClose={onClose} wide notebook>
      <div className="look-layout">
        <div className="look-stage">
          <PersonPreview look={look} />
          <b>{base.label}</b>
        </div>
        <div className="look-options">
          <span className="field-label">Character</span>
          <div className="chips">
            {BASE_IDS.map((id) => (
              <button key={id} className="chip" aria-pressed={look.base === id} onClick={() => set({ base: id })}>
                {BASES[id].label}
              </button>
            ))}
          </div>
          <span className="field-label">Hair</span>
          <div className="chips">
            {HAIR_IDS.map((id) => (
              <button
                key={id}
                className="swatch-btn look-swatch"
                style={{ background: swatch(HAIR[id], base.hair) }}
                aria-pressed={look.hair === id}
                aria-label={`Hair ${id === 'orig' ? 'original' : id}`}
                title={id === 'orig' ? 'original' : id}
                onClick={() => set({ hair: id })}
              />
            ))}
          </div>
          <span className="field-label">Top</span>
          <div className="chips">
            {TOP_IDS.map((id) => (
              <button
                key={id}
                className="swatch-btn look-swatch"
                style={{ background: swatch(TOP[id], base.top) }}
                aria-pressed={look.top === id}
                aria-label={`Top ${id === 'orig' ? 'original' : id}`}
                title={id === 'orig' ? 'original' : id}
                onClick={() => set({ top: id })}
              />
            ))}
          </div>
        </div>
      </div>
      <p className="hint">
        {townsEnabled
          ? signedIn
            ? 'Everyone in town sees your new look.'
            : 'Sign in so everyone in town can see your look.'
          : signedIn
            ? 'Your partner sees your new look too.'
            : 'Sign in to show your look to your partner.'}
      </p>
      <div className="actions">
        <button
          className="primary"
          onClick={() => {
            game().setLook(look);
            onClose();
          }}
        >
          Save look
        </button>
        <button onClick={() => setLook(randomLook())}>Surprise me</button>
        <button className="ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
