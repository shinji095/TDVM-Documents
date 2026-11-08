import { ArmyPanel } from '../ui/panels/ArmyPanel';
import { armyApi } from '../services/api/army-api';
import { progressionApi, type ProgressionState, type TrainableUnit } from '../services/api/progression-api';
import fixtures from './soldier-fixtures.json';

const catalog: Record<string, TrainableUnit[]> = fixtures;
const selector = document.getElementById('civilization') as HTMLSelectElement;
const stateSelector = document.getElementById('review-state') as HTMLSelectElement;
const root = document.getElementById('ui-root')!;
const requested = new URLSearchParams(location.search).get('civ')?.toUpperCase() ?? 'ROME';
selector.value = requested in catalog ? requested : 'ROME';
let panel: ArmyPanel;
let units: TrainableUnit[];

armyApi.getAll = async () => ({ units: units.map(unit => ({ unitCode: unit.code, name: unit.name, class: unit.line,
  quantity: stateSelector.value === 'empty' ? 0 : 120, stats: unit.stats, updatedAt: new Date().toISOString() })),
  totalSize: stateSelector.value === 'empty' ? 0 : units.length * 120, maxSize: 10000, marching: 0 });
armyApi.getTrainingQueue = async () => ({ queue: stateSelector.value === 'training' ? {
  id: 'sample-training', unitCode: units[0].code, unitName: units[0].name, quantity: 10, status: 'TRAINING',
  startedAt: new Date().toISOString(), completesAt: new Date(Date.now() + 300000).toISOString(), remainingSeconds: 300,
} : null });
progressionApi.getState = async (): Promise<ProgressionState> => ({
  age: { code: 'EMPIRE', name: 'Đế chế', index: 3, total: 4, maxBuildingLevel: 20 }, glory: 1000,
  ages: [], nextAge: null, buildings: [], units,
  queues: { construction: null, research: null, training: null, marches: [] },
});

function disableSampleMutations() {
  root.querySelectorAll<HTMLButtonElement>('.unit-action button').forEach(button => {
    button.disabled = true;
    button.title = 'Huấn luyện chỉ khả dụng trong game.';
  });
}

async function render() {
  panel?.hide();
  document.body.setAttribute('data-civ', selector.value);
  units = catalog[selector.value].map(unit => ({ ...unit, canTrain: stateSelector.value !== 'locked' || unit.tier < 3,
    requirements: stateSelector.value === 'locked' && unit.tier >= 3 ? [{ type: 'BUILDING', label: 'Nâng cấp công trình huấn luyện', current: 1, required: 10, met: false }] : [] }));
  panel = new ArmyPanel({ onClose: () => { panel.hide(); document.getElementById('reopen')!.focus(); } });
  root.replaceChildren(panel.element);
  panel.element.classList.add('visible');
  await panel.refresh();
  disableSampleMutations();
}
root.addEventListener('click', () => queueMicrotask(disableSampleMutations));
selector.addEventListener('change', () => void render());
stateSelector.addEventListener('change', () => void render());
document.getElementById('reopen')!.addEventListener('click', () => void render());
void render();
