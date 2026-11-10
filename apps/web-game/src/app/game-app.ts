import Phaser from 'phaser';
import { gameConfig, renderScale } from '../game/config/game-config';
import { setOnAuthFailure } from '../services/api/api-client';
import { showToast } from '../ui/components/Toast';
import { t } from '../i18n';

export class GameApp {
  private game: Phaser.Game;

  private fitCanvas() {
    const scale = renderScale();
    if (this.game.scale.zoom !== 1 / scale) this.game.scale.setZoom(1 / scale);
    this.game.scale.resize(Math.floor(window.innerWidth * scale), Math.floor(window.innerHeight * scale));
  }

  constructor() {
    this.game = new Phaser.Game(gameConfig);
    // Also fires when the window moves to a screen of a different density.
    window.addEventListener('resize', () => this.fitCanvas());

    setOnAuthFailure(() => {
      showToast(t('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'), 'error');
      this.game.scene.scenes.forEach((scene) => this.game.scene.stop(scene.scene.key));
      this.game.scene.start('LoginScene');
    });
  }
}
