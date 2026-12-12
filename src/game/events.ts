// Typed event bus between the Phaser world and the React UI.

/** Decorating the house: off, choosing a piece to move, or holding one to put down. */
export interface DecorState {
  mode: 'off' | 'arrange' | 'placing';
  /** The piece being placed. */
  name?: string;
  /** Whether it can go where it is now. */
  valid?: boolean;
}
export interface BusEvents {
  /** Game → UI: the player used the study desk. */
  'open-study': void;
  /** Game → UI: the player used the bookshelf. */
  'open-journal': void;
  /** Game → UI: the interaction hint under the player changed ('' hides it). */
  prompt: string;
  /** Game → UI: a short message to show. */
  toast: string;
  /** UI → Game: the touch Act button. */
  act: void;
  /** Game → UI: the active scene changed. */
  scene: 'island' | 'library' | 'house' | 'cafe' | 'visit';
  /** Game → UI: the player opened the wardrobe. */
  'open-look': void;
  /** Game → UI: open the furniture shop. */
  'open-shop': void;
  /** Game → UI: open the town panel. */
  'open-town': void;
  /** Game → UI: the noticeboard in the town square. */
  'open-notices': void;
  /** Game → UI: a mailbox: '' for mine (read my notes), or a household id (leave them a note). */
  'open-mail': string;
  /** UI → Game: walk home (from the town panel). */
  'go-home': void;
  /** UI → Game: start placing this piece of furniture (by its id). */
  place: string;
  /** UI → Game: start moving furniture around. */
  arrange: void;
  /** UI → Game: a button on the decorating bar. */
  'decor-cmd': 'put' | 'away' | 'done';
  /** Game → UI: what decorating is doing now. */
  'decor-state': DecorState;
}

/** Where the player is right now (world pixels), for the island map. Written by the world every frame. */
export const whereAmI = { scene: 'island' as BusEvents['scene'], x: 0, y: 0 };

/** True while a React panel is open: the world then ignores movement and interaction keys. */
let uiBlocking = false;
export const setUiBlocking = (v: boolean) => {
  uiBlocking = v;
};
export const isUiBlocking = () => {
  const el = document.activeElement;
  const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  return uiBlocking || typing;
};

type Handler<T> = (payload: T) => void;
const handlers = new Map<keyof BusEvents, Set<Handler<never>>>();

export const bus = {
  on<K extends keyof BusEvents>(event: K, fn: Handler<BusEvents[K]>): () => void {
    let set = handlers.get(event);
    if (!set) handlers.set(event, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set!.delete(fn as Handler<never>);
  },
  emit<K extends keyof BusEvents>(event: K, ...payload: BusEvents[K] extends void ? [] : [BusEvents[K]]): void {
    handlers.get(event)?.forEach((fn) => (fn as Handler<unknown>)(payload[0]));
  },
};

/** The on-screen joystick on touch screens: a direction with length 0..1, read by the scenes every frame. */
export const stick = { x: 0, y: 0 };
if (import.meta.env.DEV) (window as unknown as { __bus: typeof bus }).__bus = bus;
