import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { FORCE_TIMEOUT_LOOP } from '../config';
import { BootScene } from './scenes/BootScene';
import { IslandScene } from './scenes/IslandScene';
import { LibraryScene } from './scenes/LibraryScene';
import { HouseScene } from './scenes/HouseScene';
import { TownScene } from './scenes/TownScene';
import { CafeScene } from './scenes/CafeScene';
import { HubScene } from './scenes/HubScene';

/** Mounts the Phaser game into a div. React draws the menus on top; Phaser only draws the world. */
export function PhaserGame() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      pixelArt: true,
      roundPixels: true,
      backgroundColor: '#173847',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      physics: { default: 'arcade', arcade: { debug: false } },
      input: { keyboard: { target: window } },
      scene: [BootScene, IslandScene, TownScene, LibraryScene, HouseScene, CafeScene, HubScene],
      banner: false,
      fps: { target: 60, forceSetTimeOut: FORCE_TIMEOUT_LOOP },
    });
    // Development only: lets a test look around the world from the browser console.
    if (import.meta.env.DEV) (window as unknown as { __game?: Phaser.Game }).__game = game;
    return () => game.destroy(true);
  }, []);

  return <div ref={host} className="game-host" aria-label="Studyverse island. Move with WASD or the arrow keys, interact with E." />;
}
