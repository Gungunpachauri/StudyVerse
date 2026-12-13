import { createStore } from 'zustand/vanilla';

// The Study Garden's own sound mix (design board 10): birdsong, water, wind in the leaves and crickets, each on or off.
// Only you hear your mix; it is off by default and remembered. Everything is made here with Web Audio (no sound files):
// water and wind are filtered noise, birds and crickets are short tones. Crickets only sing after sunset.

export type GardenSoundId = 'birds' | 'water' | 'wind' | 'crickets';
export type GardenMix = Record<GardenSoundId, boolean>;
const KEY = 'studyverse-garden-sounds';
const OFF: GardenMix = { birds: false, water: false, wind: false, crickets: false };

function load(): GardenMix {
  try {
    return { ...OFF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GardenMix>) };
  } catch {
    return OFF;
  }
}

export const gardenMix = createStore<GardenMix>(() => load());
export function setGardenSound(id: GardenSoundId, on: boolean) {
  gardenMix.setState({ [id]: on });
  localStorage.setItem(KEY, JSON.stringify(gardenMix.getState()));
}

let ac: AudioContext | null = null;
let master: GainNode | null = null;
const beds = new Map<'water' | 'wind', { gain: GainNode; stop: () => void }>();
let birdTimer: ReturnType<typeof setTimeout> | null = null;
let cricketTimer: ReturnType<typeof setTimeout> | null = null;

function context() {
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
    if (!master) {
      master = ac.createGain();
      master.gain.value = 0.8;
      master.connect(ac.destination);
    }
    return ac;
  } catch {
    return null;
  }
}

/** A looping noise buffer: brown for water, white for wind. */
function noise(a: AudioContext, brown: boolean) {
  const len = a.sampleRate * 3;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    d[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w;
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  return src;
}

function bed(kind: 'water' | 'wind') {
  const a = context();
  if (!a || !master || beds.has(kind)) return;
  const src = noise(a, kind === 'water');
  const filter = a.createBiquadFilter();
  filter.type = kind === 'water' ? 'lowpass' : 'bandpass';
  filter.frequency.value = kind === 'water' ? 700 : 420;
  filter.Q.value = kind === 'water' ? 0.5 : 0.8;
  const gain = a.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(kind === 'water' ? 0.22 : 0.05, a.currentTime + 1.5);
  // A slow swell: lapping water, gusts of wind.
  const lfo = a.createOscillator();
  const depth = a.createGain();
  lfo.frequency.value = kind === 'water' ? 0.18 : 0.07;
  depth.gain.value = kind === 'water' ? 0.06 : 0.03;
  lfo.connect(depth).connect(gain.gain);
  if (kind === 'wind') {
    const sweep = a.createGain();
    sweep.gain.value = 180;
    lfo.connect(sweep).connect(filter.frequency);
  }
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
  beds.set(kind, {
    gain,
    stop: () => {
      gain.gain.cancelScheduledValues(a.currentTime);
      gain.gain.setValueAtTime(gain.gain.value, a.currentTime);
      gain.gain.linearRampToValueAtTime(0, a.currentTime + 0.8);
      setTimeout(() => {
        src.stop();
        lfo.stop();
      }, 900);
    },
  });
}

function chirp(a: AudioContext, at: number, from: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  if (!master) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + dur * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** A little phrase of birdsong every few seconds. */
function birds() {
  const a = context();
  if (!a) return;
  const base = 2200 + Math.random() * 1400;
  const n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const t = a.currentTime + i * (0.09 + Math.random() * 0.05);
    chirp(a, t, base * (0.9 + Math.random() * 0.2), base * (1.2 + Math.random() * 0.4), 0.07 + Math.random() * 0.05, 0.025);
  }
  birdTimer = setTimeout(birds, 2500 + Math.random() * 5000);
}

/** Crickets: three quick high chirps, about once a second. */
function crickets() {
  const a = context();
  if (!a) return;
  for (let i = 0; i < 3; i++) chirp(a, a.currentTime + i * 0.06, 4300, 4200, 0.035, 0.008, 'square');
  cricketTimer = setTimeout(crickets, 800 + Math.random() * 700);
}

/** Plays the mix while you are in the garden (crickets only after sunset); call with here = false to fade it all out. */
export function playGarden(here: boolean, mix: GardenMix, afterSunset: boolean) {
  for (const kind of ['water', 'wind'] as const) {
    const want = here && mix[kind];
    if (want && !beds.has(kind)) bed(kind);
    if (!want && beds.has(kind)) {
      beds.get(kind)!.stop();
      beds.delete(kind);
    }
  }
  const wantBirds = here && mix.birds;
  if (wantBirds && !birdTimer) birdTimer = setTimeout(birds, 600);
  if (!wantBirds && birdTimer) {
    clearTimeout(birdTimer);
    birdTimer = null;
  }
  const wantCrickets = here && mix.crickets && afterSunset;
  if (wantCrickets && !cricketTimer) cricketTimer = setTimeout(crickets, 400);
  if (!wantCrickets && cricketTimer) {
    clearTimeout(cricketTimer);
    cricketTimer = null;
  }
}
