import Phaser from 'phaser';
import { LoginScreen } from '../../ui/screens/LoginScreen';

export class LoginScene extends Phaser.Scene {
  private loginScreen: LoginScreen | null = null;

  constructor() {
    super({ key: 'LoginScene' });
  }

  create() {
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shutdown());
    this.loginScreen = new LoginScreen({
      onSuccess: (hasCivilization) => {
        this.loginScreen?.destroy();
        this.loginScreen = null;
        this.scene.start(hasCivilization ? 'CityScene' : 'CivilizationSelectScene');
      },
    });
  }

  shutdown() {
    this.loginScreen?.destroy();
    this.loginScreen = null;
  }
}
