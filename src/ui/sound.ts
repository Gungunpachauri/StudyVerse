import { gameStore } from '../store/store';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!gameStore.getState().settings.sound) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, at = 0, vol = 0.06) {
  const ac = audio();
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime + at;
  o.type = 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sound = {
  click: () => tone(660, 0.12),
  start: () => [392, 523].forEach((f, i) => tone(f, 0.35, i * 0.1)),
  complete: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.6, i * 0.12)),
  soft: () => [440, 392].forEach((f, i) => tone(f, 0.5, i * 0.14)),
};
