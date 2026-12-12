import Phaser from 'phaser';
import { generateArt, preloadArt } from '../art/generate';
import { buildPerson, preloadPeople } from '../art/people';
import { DEFAULT_LOOK, type Look } from '../../logic/people';
import { gameStore } from '../../store/store';
import { OUTDOORS } from './outdoors';

/** Both default looks plus my saved one, so the player is never drawn without a texture. */
const bootLooks = (): Look[] => {
  const mine = gameStore.getState().look;
  return mine ? [DEFAULT_LOOK.one, DEFAULT_LOOK.two, mine] : [DEFAULT_LOOK.one, DEFAULT_LOOK.two];
};

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    preloadArt(this);
    preloadPeople(this);
  }

  create() {
    generateArt(this);
    for (const l of bootLooks()) buildPerson(this.game, l);
    this.scene.start(OUTDOORS, {});
  }
}
