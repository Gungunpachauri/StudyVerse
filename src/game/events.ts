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
  scene: 'island' | 'library' | 'house' | 'cafe' | 'hub' | 'garden' | 'visit';
  /** Game → UI: the player opened the wardrobe. */
  'open-look': void;
  /** Game → UI: open the furniture shop. */
  'open-shop': void;
  /** Game → UI: open the town panel. */
  'open-town': void;
  'open-town-chat': void;
  'open-community': void;
  /** Game → UI: the noticeboard in the town square. */
  /** Which board: the Town Crier (default), the hub's Rally Board, or its Pin Wall. */
  'open-notices': 'crier' | 'rally' | 'pinwall' | void;
  /** The library's front desk: your library card. */
  'open-library-card': void;
  /** The café counter: its chalk menu. */
  'open-cafe-menu': void;
  /** The Study Garden's sign (seats and who is in each) and its book crate (sounds and sky). */
  'open-garden-sign': void;
  'open-garden-crate': void;
  /** The player walked into (true) or out of (false) the Study Garden in town: its sounds follow. */
  'in-garden': boolean;
  /** The vine arch into the mist, in town. */
  'open-mistwood': void;
  /** The sign on a free plot (its number). */
  'open-free-plot': number;
  /** A campfire I'm going to is starting (its group id): offer to walk there. */
  'campfire-due': string;
  /** The campfire sign. */
  'open-campfire': void;
  /** The break round's card at the campfire (question, marshmallow, lantern). */
  'open-fire-break': void;
  'open-sky': 'tonight' | 'last';
  /** The town map's "Walk there": a door to walk to (tile units). */
  'walk-to': { x: number; y: number };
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
/** Whether someone's chat reaches me where I am (the library whispers); set by the scene I'm in. */
/** A picture of the whole town (taken by the town scene, without people or lights) for the town map. */
/** A walk the town map asked for from inside a building: the town starts it on arrival. */
export const pendingWalk = { to: null as { x: number; y: number } | null };
export const townPicture = { url: null as string | null, w: 0, h: 0 };
export const hearing = { hears: (_uid: string) => true };

/** True while a React panel is open: the world then ignores movement and interaction keys. */
let uiBlocking = false;
/** The starting page is up: outdoor scenes show their scenic view (titleView) instead of following the player. */
let titleUp = false;
export const setTitleUp = (v: boolean) => {
  titleUp = v;
};
export const isTitleUp = () => titleUp;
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
