import { createStore } from 'zustand/vanilla';
import { onChildAdded, onDisconnect, onValue, push, ref, remove, set, type Unsubscribe } from 'firebase/database';
import { db } from './firebase';
import { town } from './town';
import { live } from './townLive';

// Voice inside a house: everyone who turned voice on is connected straight to each other (WebRTC, no server, free).
//   households/<hh>/voice/<uid>               { at }   voice is on
//   households/<hh>/signal/<to>/<from>/<id>   { kind, data, at }   the messages that connect two people
// The rules let only residents and let-in visitors use it, and a block stops it. The mic starts off.
// Without a relay server, a few very strict networks can't connect; the game says so.

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

interface VoiceState {
  /** The house whose voice I joined, or null. */
  hh: string | null;
  micOn: boolean;
  /** Others with voice on: uid -> connected yet. */
  others: Record<string, boolean>;
  error: string | null;
}
export const voice = createStore<VoiceState>(() => ({ hh: null, micOn: false, others: {}, error: null }));

let stream: MediaStream | null = null;
let stop: Unsubscribe[] = [];
const pcs = new Map<string, RTCPeerConnection>();
const players = new Map<string, HTMLAudioElement>();

const base = (hh: string) => `towns/${town.getState().townId}/households/${hh}`;
const myUid = () => town.getState().me?.uid ?? null;

function send(hh: string, to: string, kind: string, data: unknown) {
  const me = myUid();
  if (!db || !me) return;
  void set(push(ref(db, `${base(hh)}/signal/${to}/${me}`)), { kind, data: JSON.stringify(data ?? null).slice(0, 12000), at: Date.now() }).catch(() => {});
}

function drop(uid: string) {
  pcs.get(uid)?.close();
  pcs.delete(uid);
  players.get(uid)?.remove();
  players.delete(uid);
}

function connection(hh: string, uid: string): RTCPeerConnection {
  let pc = pcs.get(uid);
  if (pc) return pc;
  pc = new RTCPeerConnection(ICE);
  pcs.set(uid, pc);
  stream?.getTracks().forEach((t) => pc!.addTrack(t, stream!));
  pc.onicecandidate = (e) => e.candidate && send(hh, uid, 'ice', e.candidate.toJSON());
  pc.ontrack = (e) => {
    let a = players.get(uid);
    if (!a) {
      a = document.createElement('audio');
      a.autoplay = true;
      document.body.appendChild(a);
      players.set(uid, a);
    }
    a.srcObject = e.streams[0];
  };
  pc.onconnectionstatechange = () => {
    const st = pc!.connectionState;
    voice.setState((s) => ({ others: { ...s.others, [uid]: st === 'connected' } }));
    if (st === 'failed') voice.setState({ error: "Couldn't connect voice with someone (some networks block it)." });
  };
  return pc;
}

/** Turn voice on in the house I'm in (mic off until I switch it on). */
export async function joinVoice(): Promise<boolean> {
  const place = live.getState().place ?? '';
  const me = myUid();
  if (!db || !me || !place.startsWith('house-')) return false;
  const hh = place.slice(6);
  leaveVoice();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    voice.setState({ error: 'Voice needs the microphone. Allow it in your browser to talk.' });
    return false;
  }
  stream.getAudioTracks().forEach((t) => (t.enabled = false));
  voice.setState({ hh, micOn: false, others: {}, error: null });
  const d = db;
  const mine = ref(d, `${base(hh)}/voice/${me}`);
  await set(mine, { at: Date.now() });
  void onDisconnect(mine).remove();

  // Who else has voice on: the one with the smaller id calls, so two people never call each other at once.
  stop.push(
    onValue(ref(d, `${base(hh)}/voice`), (snap) => {
      const on = Object.keys((snap.val() as object | null) ?? {}).filter((u) => u !== me && !live.getState().blocked.includes(u));
      for (const u of [...pcs.keys()]) if (!on.includes(u)) drop(u);
      voice.setState((s) => ({ others: Object.fromEntries(on.map((u) => [u, s.others[u] ?? false])) }));
      for (const u of on)
        if (!pcs.has(u) && me < u) {
          const pc = connection(hh, u);
          void pc
            .createOffer()
            .then((o) => pc.setLocalDescription(o))
            .then(() => send(hh, u, 'offer', pc.localDescription));
        }
    }),
  );
  // Messages for me: answer offers, take answers and network routes, then clear each one.
  stop.push(
    onChildAdded(ref(d, `${base(hh)}/signal/${me}`), (fromSnap) => {
      const from = fromSnap.key!;
      const off = onChildAdded(fromSnap.ref, async (m) => {
        const { kind, data } = m.val() as { kind: string; data: string };
        void remove(m.ref).catch(() => {});
        if (live.getState().blocked.includes(from)) return;
        const body = JSON.parse(data);
        if (kind === 'bye') return drop(from);
        const pc = connection(hh, from);
        try {
          if (kind === 'offer') {
            await pc.setRemoteDescription(body);
            await pc.setLocalDescription(await pc.createAnswer());
            send(hh, from, 'answer', pc.localDescription);
          } else if (kind === 'answer') await pc.setRemoteDescription(body);
          else if (kind === 'ice' && body) await pc.addIceCandidate(body);
        } catch (e) {
          console.warn('[studyverse] voice', e);
        }
      });
      stop.push(off);
    }),
  );
  // Walking out of the house turns voice off.
  stop.push(live.subscribe((s) => s.place !== `house-${hh}` && leaveVoice()));
  return true;
}

export function setMic(on: boolean) {
  stream?.getAudioTracks().forEach((t) => (t.enabled = on));
  voice.setState({ micOn: on && !!stream });
}

export function leaveVoice() {
  const { hh } = voice.getState();
  const me = myUid();
  const fns = stop;
  stop = [];
  fns.forEach((f) => f());
  if (hh && me && db) {
    for (const u of pcs.keys()) send(hh, u, 'bye', null);
    void remove(ref(db, `${base(hh)}/voice/${me}`)).catch(() => {});
  }
  for (const u of [...pcs.keys()]) drop(u);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (hh) voice.setState({ hh: null, micOn: false, others: {}, error: null });
}
