import { el } from '../dom';
import { iconMarkup, type IconName } from '../icons';
import { t } from '../../i18n';

/**
 * The four places the game is played in, as in the classic browser strategy layout:
 * the Hall (the court where the realm is run), the City (buildings), the Region
 * (the land around the city) and the World (the whole atlas).
 */
export type SceneKey = 'hall' | 'city' | 'region' | 'world';

const SCENES: Array<{ key: SceneKey; icon: IconName; label: string; hint: string }> = [
  { key: 'hall', icon: 'action-menu', label: t('Đại sảnh'), hint: t('Triều chính, anh hùng, nghiên cứu, bang hội') },
  { key: 'city', icon: 'action-build', label: t('Thành'), hint: t('Công trình và tuyển quân') },
  { key: 'region', icon: 'action-world', label: t('Vùng'), hint: t('Ngoại thành riêng: mỏ tài nguyên và quái nhỏ') },
  { key: 'world', icon: 'action-map', label: t('Thế giới'), hint: t('Lãnh thổ, vùng tranh chấp, công thành') },
];

export class SceneSwitcher {
  readonly element: HTMLElement;
  private buttons = new Map<SceneKey, HTMLButtonElement>();

  constructor(onSelect: (scene: SceneKey) => void) {
    this.element = el('nav', { className: 'scene-switcher', attrs: { 'aria-label': t('Bối cảnh') } });
    for (const scene of SCENES) {
      const button = el('button', { className: 'scene-btn', attrs: { title: scene.hint, 'data-scene': scene.key } }) as HTMLButtonElement;
      button.append(el('span', { className: 'icon', html: iconMarkup(scene.icon) }), el('span', { text: scene.label }));
      button.addEventListener('click', () => onSelect(scene.key));
      this.buttons.set(scene.key, button);
      this.element.appendChild(button);
    }
  }

  setActive(scene: SceneKey) {
    this.buttons.forEach((button, key) => {
      button.classList.toggle('active', key === scene);
      if (key === scene) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
}
