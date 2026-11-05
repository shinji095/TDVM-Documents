import Phaser from 'phaser';
import { generateCoreTextures, generateNpcTexture } from '../textures/generateTextures';
import { tokenStorage } from '../../services/token-storage';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload() {
    // Rome draws from its rendered art kit, loaded by CityScene once the era is known.
    const civilizations = ['egypt', 'persia', 'zhongguo'];
    for (const civilization of civilizations) {
      this.load.svg(
        `civ-${civilization}-building-TOWN_HALL`,
        `/assets/civilizations/${civilization}/buildings/town-hall.svg`,
        { width: 192, height: 224 },
      );
    }

    this.load.spritesheet(
      'town-buildings-1',
      '/assets/vendor/screaming-brain/processed/town-buildings-1.png',
      { frameWidth: 64, frameHeight: 96 },
    );
    this.load.spritesheet(
      'town-buildings-2',
      '/assets/vendor/screaming-brain/processed/town-buildings-2.png',
      { frameWidth: 64, frameHeight: 96 },
    );
    this.load.spritesheet(
      'town-buildings-3',
      '/assets/vendor/screaming-brain/processed/town-buildings-3.png',
      { frameWidth: 64, frameHeight: 96 },
    );
  }

  create() {
    generateCoreTextures(this);
    generateNpcTexture(this);

    const nextScene = tokenStorage.isAuthenticated() ? 'CityScene' : 'LoginScene';
    this.scene.start(nextScene);
  }
}
