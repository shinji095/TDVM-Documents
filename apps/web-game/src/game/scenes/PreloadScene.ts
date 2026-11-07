import Phaser from 'phaser';
import { generateCoreTextures, generateNpcTexture } from '../textures/generateTextures';
import { tokenStorage } from '../../services/token-storage';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  create() {
    generateCoreTextures(this);
    generateNpcTexture(this);

    const nextScene = tokenStorage.isAuthenticated() ? 'CityScene' : 'LoginScene';
    this.scene.start(nextScene);
  }
}
