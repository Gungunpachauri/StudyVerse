// Hints worded for the device: keys on a computer, the on-screen buttons on a phone or tablet.

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export const hint = {
  /** "press F" / "tap Study". */
  study: touch ? 'tap Study' : 'press F',
  /** How to get up again. */
  stand: touch ? 'Move the joystick to stand up.' : 'Press E or move to stand up.',
  /** Turning round on a bench (keyboard only). */
  turn: touch ? '' : ' Press R to turn around.',
};
