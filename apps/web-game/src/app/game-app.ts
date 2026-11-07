import Phaser from 'phaser';
import { gameConfig } from '../game/config/game-config';
import { setOnAuthFailure } from '../services/api/api-client';
import { showToast } from '../ui/components/Toast';
import { t } from '../i18n';

export class GameApp {
  private game: Phaser.Game;

  constructor() {
    this.game = new Phaser.Game(gameConfig);

    setOnAuthFailure(() => {
      showToast(t('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'), 'error');
      this.game.scene.scenes.forEach((scene) => this.game.scene.stop(scene.scene.key));
      this.game.scene.start('LoginScene');
    });
  }
}
