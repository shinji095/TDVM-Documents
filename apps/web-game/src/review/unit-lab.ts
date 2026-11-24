import { battleAssetUrl } from '../game/battle/battle-asset-url';
import { rulesFromConfig, type SquadSetup } from '@tdvm/battle-engine';
import config from '../../../../docs/GAME_CONFIG.seed.json';
import { BattlefieldScreen } from '../ui/screens/BattlefieldScreen';
import { localServer } from './local-battle-server';
import { el } from '../ui/dom';

const civilizations = {
  roman: { name: 'La Mã', code: 'ROME', hero: 'Marcus', directory: 'rome' },
  egypt: { name: 'Ai Cập', code: 'EGYPT', hero: 'Khepri', directory: 'egypt' },
  persia: { name: 'Ba Tư', code: 'PERSIA', hero: 'Darius', directory: 'persia' },
  zhongguo: { name: 'Trung Hoa', code: 'ZHONGGUO', hero: 'Triệu Vân', directory: 'zhongguo' },
} as const;
type Civ = keyof typeof civilizations;
const rules = rulesFromConfig(config);
const hero = { code: 'HERO', troop_type: 'HERO', name: 'Tướng', hp: 5100, attack: 300, defense: 55, art: 'hero-2' };
const form = document.querySelector<HTMLFormElement>('#match')!;
const setup = document.getElementById('setup')!;
const configure = document.getElementById('configure')!;
const lastResult = document.getElementById('last-result')!;

function sidePicker(title: string, initial: Civ, selectedCode: string) {
  const box = el('fieldset');
  const civ = el('select');
  const troop = el('select');
  const quantity = el('input', { attrs: { type: 'number', min: '1', max: '500', step: '1', required: '', value: '50' } });
  const portrait = el('img', { attrs: { alt: '' } });
  const stats = el('output', { attrs: { 'aria-live': 'polite' } });
  function label(text: string, control: HTMLElement) {
    const label = el('label', { text });
    label.append(control);
    return label;
  }
  for (const [key, value] of Object.entries(civilizations)) civ.add(new Option(value.name, key));
  civ.value = initial;
  const current = () => civilizations[civ.value as Civ];
  const numberLabel = label('Quân số', quantity);
  const units = () => config.army.units.filter(unit => !unit.civilization || unit.civilization === current().code);
  const selected = () => units().find(unit => unit.code === troop.value) ?? hero;
  function details() {
    const unit = selected();
    quantity.disabled = unit.code === 'HERO';
    numberLabel.hidden = quantity.disabled;
    portrait.src = battleAssetUrl(`/assets/civilizations/${current().directory}/units/portraits/${unit.art}-realistic.webp`);
    stats.textContent = `HP ${unit.hp} · Công ${unit.attack} · Thủ ${unit.defense}`;
  }
  function rebuild(wanted: string) {
    troop.replaceChildren(...units().map(unit => new Option(unit.name, unit.code)), new Option(current().hero, 'HERO'));
    if (Array.from(troop.options).some(o => o.value === wanted)) troop.value = wanted;
    details();
  }
  civ.addEventListener('change', () => rebuild(troop.value));
  troop.addEventListener('change', details);
  const info = el('div', { className: 'lab-unit' });
  info.append(portrait, stats);
  box.append(el('legend', { text: title }), label('Nền văn minh', civ), label('Đơn vị', troop), numberLabel, info);
  document.getElementById('sides')!.append(box);
  rebuild(selectedCode);
  return {
    civ: () => civ.value as Civ,
    squad(): SquadSetup {
      const u = selected();
      return {
        code: u.code, troopType: u.troop_type, civilizationCode: current().code, hp: u.hp, attack: u.attack, defense: u.defense,
        quantity: quantity.disabled ? 1 : quantity.valueAsNumber, name: quantity.disabled ? current().hero : u.name,
        ...(u.code === 'HERO' ? { heroId: title + '-' + current().code, mp: 120, maxMp: 120, skills: [{
          code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250,
          attackPermille: 180, defensePermille: 0, healPermille: 0,
        }] } : {}),
        ...('building_damage' in u && typeof u.building_damage === 'number' ? { buildingDamage: u.building_damage } : {}),
      };
    },
  };
}
const own = sidePicker('Quân ta', 'egypt', 'CHARIOT');
const enemy = sidePicker('Quân địch', 'roman', 'ARMORED_KNIGHT');
let screen: BattlefieldScreen | undefined;
function returnToSetup() {
  screen?.destroy();
  screen = undefined;
  setup.hidden = false;
  configure.hidden = true;
  form.querySelector('button')?.focus();
}
configure.addEventListener('click', returnToSetup);
function startBattle() {
  if (screen || !form.reportValidity()) return;
  const opponent = enemy.squad();
  const battle = localServer({ rules, seed: 'unit-lab', attacker: [{ ...own.squad(), x: 540, y: 600 }],
    defender: [{ ...opponent, x: 1460, y: 600 }] }, opponent.name!);
  document.body.dataset.civ = civilizations[own.civ()].code;
  lastResult.textContent = '';
  screen = new BattlefieldScreen({ enemyName: opponent.name!, battle: battle.first, transport: battle.transport,
    artCivilizations: [own.civ(), enemy.civ()], terrain: 'plains',
    onEnd(result) {
      lastResult.textContent = 'Trận vừa rồi · ' + ({ VICTORY: 'Chiến thắng', DEFEAT: 'Thất bại', DRAW: 'Hòa' })[result];
      returnToSetup();
    } });
  document.getElementById('ui-root')!.append(screen.element);
  setup.hidden = true;
  configure.hidden = false;
}
const start = form.querySelector<HTMLButtonElement>('button')!;
function handleStart(event: Event) {
  event.preventDefault();
  try {
    startBattle();
  } catch (error) {
    returnToSetup();
    lastResult.textContent = 'Không thể mở chiến trường. ' + (error instanceof Error ? error.message : String(error));
  }
}
start.addEventListener('click', handleStart);
form.addEventListener('submit', handleStart);
start.disabled = false;
lastResult.textContent = '';
