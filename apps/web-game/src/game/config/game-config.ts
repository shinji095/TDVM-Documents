import Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene';
import { PreloadScene } from '../scenes/PreloadScene';
import { LoginScene } from '../scenes/LoginScene';
import { CivilizationSelectScene } from '../scenes/CivilizationSelectScene';
import { CityScene } from '../scenes/CityScene';

export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: window.innerWidth,
  height: window.innerHeight,
  parent: 'game-container',
  backgroundColor: '#1a1a1a',
  scale: {
    mode: Phaser.Scale.RESIZE,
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
