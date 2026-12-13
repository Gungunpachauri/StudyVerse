import Phaser from 'phaser';

// Name boards: a little painted board with a name on it, hung over a door or set above a board or a corner, so
// everyone can tell what a place is for. Drawn with the town's pixel font, crisp at any zoom.

export type SignStyle = 'wood' | 'chalk' | 'brass' | 'rose' | 'mint' | 'night';

const STYLES: Record<SignStyle, { bg: number; inner: number; edge: number; ink: string }> = {
  wood: { bg: 0xaa7959, inner: 0xdcb98a, edge: 0x754c60, ink: '#4a2c3a' },
  chalk: { bg: 0x754c60, inner: 0x3f5a48, edge: 0x2e2440, ink: '#eef3e2' },
  brass: { bg: 0x8a6a3a, inner: 0xeac77a, edge: 0x5a3e2e, ink: '#4a2c1a' },
  rose: { bg: 0x8e3a40, inner: 0xf4d6d0, edge: 0x5a2430, ink: '#8e3a40' },
  mint: { bg: 0x4f6b47, inner: 0xdcefd8, edge: 0x2e3e2a, ink: '#2e4a34' },
  night: { bg: 0x2e2440, inner: 0x3a3f6e, edge: 0x1c1830, ink: '#ffe39a' },
};

/**
 * A name board centred on (x, y): `y` is its bottom edge. `hang` draws two short chains up to whatever it hangs from.
 * Returns the parts, to hide or destroy together.
 */
export function nameBoard(
  scene: Phaser.Scene,
  x: number,
  y: number,
  name: string,
  opts: { style?: SignStyle; depth?: number; size?: number; hang?: boolean } = {},
): Phaser.GameObjects.GameObject[] {
  const st = STYLES[opts.style ?? 'wood'];
  const depth = opts.depth ?? y;
  const text = scene.add
    .text(x, y - 3, name, { fontFamily: 'Pixelify Sans, sans-serif', fontSize: `${opts.size ?? 7}px`, color: st.ink })
    .setOrigin(0.5, 1)
    .setResolution(6)
    .setDepth(depth + 0.2);
  const w = Math.ceil(text.width) + 10;
  const h = Math.ceil(text.height) + 4;
  const g = scene.add.graphics().setDepth(depth);
  const left = Math.round(x - w / 2);
  const top = y - h;
  g.fillStyle(st.edge).fillRect(left - 1, top - 1, w + 2, h + 2);
  g.fillStyle(st.bg).fillRect(left, top, w, h);
  g.fillStyle(st.inner).fillRect(left + 1, top + 1, w - 2, h - 3);
  g.fillStyle(0xffffff, 0.25).fillRect(left + 1, top + 1, w - 2, 1);
  if (opts.hang) {
    g.fillStyle(st.edge);
    for (const cx of [left + 4, left + w - 5]) for (let k = 1; k <= 4; k += 2) g.fillRect(cx, top - k - 1, 1, 1);
  }
  return [g, text];
}
