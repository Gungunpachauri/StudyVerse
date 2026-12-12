import Phaser from 'phaser';

/**
 * A speech bubble over a character's head: a white rounded box with a little tail, holding one chat line.
 * Show it with `say`, keep it above its owner with `follow` every frame; it fades out on its own.
 */
export class Bubble {
  private box: Phaser.GameObjects.Container;
  private bg: Phaser.GameObjects.Graphics;
  private text: Phaser.GameObjects.Text;
  private hideAt = 0;
  private fading = false;

  constructor(private scene: Phaser.Scene) {
    this.bg = scene.add.graphics();
    this.text = scene.add
      .text(0, 0, '', { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '8px', color: '#3b2a1e', align: 'center', wordWrap: { width: 96 } })
      .setOrigin(0.5, 1)
      .setResolution(4);
    this.box = scene.add.container(0, 0, [this.bg, this.text]).setDepth(8600).setVisible(false);
  }

  /** Shows a line for a few seconds (longer lines stay a little longer). */
  say(line: string) {
    this.text.setText(line);
    const w = Math.ceil(this.text.width) + 8;
    const h = Math.ceil(this.text.height) + 4;
    this.text.setPosition(0, -5);
    const g = this.bg.clear();
    g.fillStyle(0x5c4e92, 1).fillRoundedRect(-w / 2 - 1, -h - 4, w + 2, h + 2, 4);
    g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h - 3, w, h, 3);
    // The tail, pointing down at the speaker.
    g.fillStyle(0x5c4e92, 1).fillTriangle(-4, -3, 4, -3, 0, 2);
    g.fillStyle(0xffffff, 1).fillTriangle(-3, -4, 3, -4, 0, 0);
    this.scene.tweens.killTweensOf(this.box);
    this.box.setAlpha(1).setVisible(true);
    this.fading = false;
    this.hideAt = this.scene.time.now + Math.min(9000, 3500 + line.length * 70);
  }

  /** Keeps the bubble above (x, headY), and hides it while its owner is not shown. */
  follow(x: number, headY: number, shown: boolean) {
    this.box.setPosition(Math.round(x), Math.round(headY));
    if (!shown) {
      this.box.setVisible(false);
      return;
    }
    if (this.hideAt && this.scene.time.now > this.hideAt && !this.fading) {
      this.fading = true;
      this.scene.tweens.add({ targets: this.box, alpha: 0, duration: 400, onComplete: () => this.box.setVisible(false) });
    }
    if (!this.fading && this.hideAt > this.scene.time.now) this.box.setVisible(true);
  }

  destroy() {
    this.box.destroy();
  }
}
