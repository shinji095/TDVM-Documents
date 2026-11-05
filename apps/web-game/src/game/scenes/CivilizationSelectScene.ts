import Phaser from 'phaser';
import { CivilizationSelectScreen } from '../../ui/screens/CivilizationSelectScreen';

export class CivilizationSelectScene extends Phaser.Scene {
  private screen: CivilizationSelectScreen | null = null;

  constructor() {
    super({ key: 'CivilizationSelectScene' });
  }

  create() {
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
    this.screen = new CivilizationSelectScreen({
      onSelected: () => {
        this.screen?.destroy();
        this.screen = null;
        this.scene.start('CityScene');
      },
    });
  }

  shutdown() {
    this.screen?.destroy();
    this.screen = null;
  }
}
