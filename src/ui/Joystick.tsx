import { useEffect, useRef, useState } from 'react';
import { stick } from '../game/events';

const RADIUS = 40;

/** A thumb joystick for touch screens: drag the knob to walk. The scenes read the direction from `stick`. */
export function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);

  const release = () => {
    active.current = null;
    stick.x = 0;
    stick.y = 0;
    setKnob({ x: 0, y: 0 });
  };
  // Never leave the player walking if this goes away mid-drag (a panel opening, a scene change).
  useEffect(() => release, []);

  const move = (clientX: number, clientY: number) => {
    const r = base.current!.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    stick.x = dx / RADIUS;
    stick.y = dy / RADIUS;
    setKnob({ x: dx, y: dy });
  };

  return (
    <div
      ref={base}
      className="joystick"
      aria-label="Walk"
      onPointerDown={(e) => {
        active.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => active.current === e.pointerId && move(e.clientX, e.clientY)}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
