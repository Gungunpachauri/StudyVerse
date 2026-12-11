// Development helper: open the app with ?speed=60 to make 1 real second count as 1 study minute.
// Ignored in the live build, so study time is always real there.
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const TIME_SCALE = import.meta.env.DEV ? Math.min(600, Math.max(1, Number(params.get('speed')) || 1)) : 1;

// Development helper: ?tick drives the game loop with timers instead of requestAnimationFrame,
// for automated testing in a background browser tab.
export const FORCE_TIMEOUT_LOOP = params.has('tick');

export const TILE = 16;
