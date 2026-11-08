/** Backend-free visual review of the actual game panel, using clearly marked fixture data. */
import { HeroPanel } from '../ui/panels/HeroPanel';
import { heroApi, type Hero, type HeroOverview } from '../services/api/hero-api';
import { armyApi } from '../services/api/army-api';
import { progressionApi } from '../services/api/progression-api';

import { makeOverview } from './hero-fixtures';
import { CIVILIZATION_CODES } from '../game/art/asset-urls';
let overview: HeroOverview;

heroApi.overview = async () => overview;
armyApi.getAll = async () => ({ units: [], totalSize: 0, marching: 0, maxSize: 10000 });
progressionApi.getState = async () => ({ units: [] }) as unknown as Awaited<ReturnType<typeof progressionApi.getState>>;
const root = document.getElementById('ui-root')!;
const selector = document.getElementById('civilization') as HTMLSelectElement;
const requested = new URLSearchParams(location.search).get('civ')?.toUpperCase() ?? 'ROME';
selector.value = CIVILIZATION_CODES.some(code => code === requested) ? requested : 'ROME';
let panel: HeroPanel;
function disableSampleMutations() {
  root.querySelectorAll<HTMLButtonElement>('.small-btn').forEach(button => {
    button.disabled = true;
    button.title = 'Thao tác thay đổi dữ liệu chỉ khả dụng trong game.';
  });
}
async function render() {
  document.body.setAttribute('data-civ', selector.value);
  overview = makeOverview(selector.value);
  panel = new HeroPanel({ onClose: () => { panel.element.classList.remove('visible'); selector.focus(); }, onChanged: () => {} });
  root.replaceChildren(panel.element);
  panel.element.classList.add('visible');
  await panel.refresh();
  disableSampleMutations();
}
root.addEventListener('click', () => queueMicrotask(disableSampleMutations));
selector.addEventListener('change', () => { void render(); });
void render();
