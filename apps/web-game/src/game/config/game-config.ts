import Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene';
import { PreloadScene } from '../scenes/PreloadScene';
import { LoginScene } from '../scenes/LoginScene';
import { CivilizationSelectScene } from '../scenes/CivilizationSelectScene';
import { CityScene } from '../scenes/CityScene';

/** Canvas pixels per CSS pixel. At 1 a high-density screen stretches the whole picture and it looks soft. */
export function renderScale() {
  return Math.min(window.devicePixelRatio || 1, 2);
}

export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: '#1a1a1a',
  scale: {
    // RESIZE always sizes the canvas in CSS pixels, so GameApp keeps it fitted to the window instead.
    mode: Phaser.Scale.NONE,
    width: Math.floor(window.innerWidth * renderScale()),
    height: Math.floor(window.innerHeight * renderScale()),
    zoom: 1 / renderScale(),
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: {
    // By default Phaser also listens on the window and treats clicks on anything else as clicks on
    // the game, so a click on a panel or the world map opened whatever building lay beneath it.
    windowEvents: false,
    mouse: {
      preventDefaultWheel: true,
    },
  },
  scene: [BootScene, PreloadScene, LoginScene, CivilizationSelectScene, CityScene],
};
