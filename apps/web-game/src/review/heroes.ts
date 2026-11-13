/** Backend-free visual review of the actual game panel, using clearly marked fixture data. */
import { HeroPanel } from '../ui/panels/HeroPanel';
import { heroApi, type Hero, type HeroOverview } from '../services/api/hero-api';
import { armyApi } from '../services/api/army-api';
import { progressionApi } from '../services/api/progression-api';

import soldierCatalog from './soldier-fixtures.json';
import { makeOverview } from './hero-fixtures';
import { CIVILIZATION_CODES } from '../game/art/asset-urls';
let overview: HeroOverview;

heroApi.overview = async () => overview;
const sampleUnits = () => (soldierCatalog as Record<string, unknown[]>)[selector.value] ?? soldierCatalog.ROME;
armyApi.getAll = async () => ({ units: (sampleUnits() as { code: string; name: string; line: string }[]).map(unit => ({ unitCode: unit.code, name: unit.name, class: unit.line, quantity: 1500 })), totalSize: 0, marching: 0, maxSize: 10000 }) as unknown as Awaited<ReturnType<typeof armyApi.getAll>>;
progressionApi.getState = async () => ({ units: sampleUnits() }) as unknown as Awaited<ReturnType<typeof progressionApi.getState>>;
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
  if (new URLSearchParams(location.search).get('view') === 'tavern') panel.focusBuilding('TAVERN');
  root.replaceChildren(panel.element);
  panel.element.classList.add('visible');
  await panel.refresh();
  disableSampleMutations();
}
root.addEventListener('click', () => queueMicrotask(disableSampleMutations));
selector.addEventListener('change', () => { void render(); });
void render();
