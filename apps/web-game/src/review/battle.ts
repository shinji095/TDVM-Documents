import {
  DEFAULT_RULES, CZ_HIGHLANDS_SIZE, czSiegeLayout,
  type BattleSetup, type EncounterTerrain, type SquadSetup,
} from '@tdvm/battle-engine';
import { battleAssetUrl } from '../game/battle/battle-asset-url';
import { meleeFields, type FieldDrill } from './melee-fields';
import { localServer } from './local-battle-server';
import type { BattleArtCivilization } from '../game/battle/battle-art';
import type { BattleTerrain } from '../game/battle/battle-terrain';
import { BattlefieldScreen } from '../ui/screens/BattlefieldScreen';
import { BattleChoiceModal } from '../ui/modals/BattleChoiceModal';
import { BattleResultModal } from '../ui/modals/BattleResultModal';

/**
 * The battlefield without a server or an account. A stand-in plays the server's part with the real
 * engine: it replays the commands it is handed and answers with its own fingerprint, so a
 * disagreement between the two copies shows up here just as it would in the game.
 */
const root = document.getElementById('ui-root')!;
const scenario = document.getElementById('review-scenario') as HTMLSelectElement;
const start = document.getElementById('review-start') as HTMLSelectElement;
document.body.setAttribute('data-civ', 'ROME');

const unit = (code: string, troopType: string, quantity: number, hp: number, attack: number, defense: number, name?: string): SquadSetup => ({ code, troopType, quantity, hp, attack, defense, name });
const rules = {
  ...DEFAULT_RULES,
  // As the game config has it: soldiers without engines barely mark a wall.
  wallDivisor: 300,
  counters: {
    FOOT: { PIKE: 1250, ARCHER: 800, CAVALRY: 800, SIEGE: 1250 }, PIKE: { FOOT: 800, CAVALRY: 1250 },
    ARCHER: { FOOT: 1250, CAVALRY: 800, SIEGE: 800 }, CAVALRY: { FOOT: 1250, PIKE: 800, ARCHER: 1250, SIEGE: 1500 },
  },
};
const kamixin = czSiegeLayout({ ...rules, ...CZ_HIGHLANDS_SIZE, terrain: 'cz-highlands' }, 4);
type Scenario = {
  name: string;
  attacker: SquadSetup[];
  defender: SquadSetup[];
  art?: readonly [BattleArtCivilization, BattleArtCivilization];
  terrain?: BattleTerrain;
  encounter?: EncounterTerrain;
  wide?: boolean;
  individual?: boolean;
  rally?: BattleSetup['rules']['rally'];
  drills?: FieldDrill[];
  fieldSize?: { width: number; height: number };
};

function civilizationBattle(
  civilization: BattleArtCivilization,
  name: string,
  terrain: BattleTerrain,
  specials: [SquadSetup, SquadSetup],
): Scenario {
  return {
    name: 'Quân La Mã',
    art: [civilization, 'roman'],
    terrain,
    wide: true,
    attacker: [
      { ...unit('INFANTRY', 'FOOT', 120, 100, 20, 15, `Bộ binh ${name}`), x: 650, y: 395 },
      { ...unit('PIKE_GUARD', 'PIKE', 72, 243, 40, 17, `Giáo binh Cận vệ ${name}`), x: 680, y: 645 },
      { ...unit('ARCHER_ELITE', 'ARCHER', 84, 80, 38, 8, `Cung thủ Tinh nhuệ ${name}`), x: 370, y: 530 },
      { ...unit('CAVALRY_IMPERIAL', 'CAVALRY', 30, 488, 50, 30, `Kỵ binh Hoàng gia ${name}`), x: 615, y: 950 },
      { ...specials[0], x: 365, y: 220 },
      { ...specials[1], x: 355, y: 820 },
    ],
    defender: [
      { ...unit('INFANTRY', 'FOOT', 150, 100, 20, 15, 'Lính lê dương'), x: 1410, y: 520 },
      { ...unit('PIKE_GUARD', 'PIKE', 105, 243, 40, 17), x: 1400, y: 765 },
      { ...unit('ARCHER_ELITE', 'ARCHER', 110, 80, 38, 8), x: 1640, y: 590 },
      { ...unit('CAVALRY_IMPERIAL', 'CAVALRY', 48, 488, 50, 30), x: 1480, y: 285 },
    ],
  };
}

const SCENARIOS: Record<string, Scenario> = {
  roman: {
    art: ['roman', 'roman'],
    name: 'Quân địch',
    wide: true,
    attacker: [
      { ...unit('INFANTRY', 'FOOT', 120, 100, 20, 15, 'Lính lê dương'), x: 590, y: 570 },
      { ...unit('ARCHER_ELITE', 'ARCHER', 84, 80, 38, 8, 'Cung thủ Tinh nhuệ'), x: 390, y: 755 },
      { ...unit('PIKE_GUARD', 'PIKE', 92, 243, 40, 17, 'Giáo binh Cận vệ'), x: 605, y: 370 },
      { ...unit('CAVALRY_IMPERIAL', 'CAVALRY', 54, 488, 50, 30, 'Kỵ binh Hoàng gia'), x: 495, y: 965 },
    ],
    defender: [
      { ...unit('INFANTRY', 'FOOT', 110, 100, 20, 15, 'Lính lê dương'), x: 1410, y: 630 },
      { ...unit('ARCHER', 'ARCHER', 78, 60, 25, 5, 'Cung thủ La Mã'), x: 1610, y: 445 },
      { ...unit('PIKE', 'PIKE', 88, 100, 25, 8, 'Giáo binh La Mã'), x: 1395, y: 830 },
      { ...unit('CAVALRY', 'CAVALRY', 49, 150, 30, 10, 'Kỵ binh La Mã'), x: 1505, y: 235 },
    ],
  },
  'roman-special': {
    art: ['roman', 'roman'],
    name: 'Quân địch',
    wide: true,
    attacker: [
      { ...unit('GLADIATOR', 'FOOT', 38, 750, 225, 36), x: 690, y: 520 },
      { ...unit('ARMORED_KNIGHT', 'CAVALRY', 26, 938, 150, 75), x: 560, y: 865 },
      { ...unit('GIANT_CROSSBOW', 'SIEGE', 12, 180, 40, 8), x: 560, y: 325, buildingDamage: 30 },
      { ...unit('TREBUCHET', 'SIEGE', 10, 260, 30, 15), x: 390, y: 695, buildingDamage: 150 },
    ],
    defender: [
      { ...unit('GLADIATOR', 'FOOT', 34, 750, 225, 36), x: 1310, y: 675 },
      { ...unit('ARMORED_KNIGHT', 'CAVALRY', 25, 938, 150, 75), x: 1440, y: 335 },
      { ...unit('GIANT_CROSSBOW', 'SIEGE', 11, 180, 40, 8), x: 1440, y: 870, buildingDamage: 30 },
      { ...unit('TREBUCHET', 'SIEGE', 9, 260, 30, 15), x: 1610, y: 505, buildingDamage: 150 },
    ],
  },
  valley: {
    art: ['roman', 'zhongguo'],
    encounter: 'coast',
    name: 'Quân Trung Hoa',
    fieldSize: { width: 5000, height: 3000 },
    attacker: [
      { ...unit('INFANTRY_GUARD', 'FOOT', 160, 243, 40, 17), x: 1190, y: 1670 },
      { ...unit('PIKE_GUARD', 'PIKE', 98, 243, 40, 17), x: 1400, y: 1400 },
      { ...unit('ARCHER_ELITE', 'ARCHER', 120, 80, 38, 8), x: 1020, y: 1860 },
      { ...unit('CAVALRY_IMPERIAL', 'CAVALRY', 55, 488, 50, 30), x: 1330, y: 2040 },
    ],
    defender: [
      { ...unit('INFANTRY_GUARD', 'FOOT', 155, 243, 40, 17), x: 3100, y: 1260 },
      { ...unit('PIKE_GUARD', 'PIKE', 105, 243, 40, 17), x: 3340, y: 1510 },
      { ...unit('ARCHER_ELITE', 'ARCHER', 115, 80, 38, 8), x: 3630, y: 1160 },
      { ...unit('MANGUDAI', 'CAVALRY', 24, 1125, 132, 75), x: 3240, y: 1020 },
    ],
  },
  egypt: civilizationBattle('egypt', 'Ai Cập', 'desert', [
    unit('CHARIOT', 'CAVALRY', 18, 1125, 225, 75),
    unit('ANUBIS_GUARD', 'PIKE', 24, 750, 150, 36),
  ]),
  persia: civilizationBattle('persia', 'Ba Tư', 'highlands', [
    unit('WAR_ELEPHANT', 'CAVALRY', 15, 1312, 236, 45),
    unit('MUSLIM_CAVALIER', 'FOOT', 22, 938, 173, 75),
  ]),
  zhongguo: civilizationBattle('zhongguo', 'Trung Hoa', 'river', [
    unit('MANGUDAI', 'CAVALRY', 18, 1125, 132, 75),
    unit('CHU_KO_NU', 'ARCHER', 24, 750, 150, 40),
  ]),
  mixed: {
    art: ['roman', 'roman'],
    encounter: 'camp',
    name: 'Trại Cướp Đồi Sói (Lv.6)',
    attacker: [unit('INFANTRY', 'FOOT', 160, 100, 20, 15), unit('PIKE', 'PIKE', 120, 100, 25, 8), unit('ARCHER', 'ARCHER', 140, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 60, 150, 30, 10)],
    defender: [unit('INFANTRY', 'FOOT', 150, 100, 20, 15), unit('ARCHER', 'ARCHER', 120, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 70, 150, 30, 10), unit('WILD_WOLF', 'MONSTER', 90, 84, 42, 9, 'Sói Hoang')],
  },
  small: {
    art: ['roman', 'roman'],
    encounter: 'hunt',
    name: 'Bầy Heo Rừng (Lv.1)',
    attacker: [unit('INFANTRY', 'FOOT', 40, 100, 20, 15), unit('ARCHER', 'ARCHER', 30, 60, 25, 5)],
    defender: [unit('SMALL_BOAR', 'MONSTER', 45, 49, 40, 6, 'Heo Rừng Nhỏ')],
  },
  boss: {
    art: ['roman', 'roman'],
    encounter: 'boss-river',
    name: 'Hang Vua Sói',
    attacker: [unit('INFANTRY_GUARD', 'FOOT', 115, 243, 40, 17), unit('PIKE_GUARD', 'PIKE', 96, 243, 40, 17), unit('ARCHER_ELITE', 'ARCHER', 125, 80, 38, 8)],
    defender: [unit('KING_OF_WOLVES', 'MONSTER', 1, 5000, 180, 30, 'Vua Sói'), unit('WILD_WOLF', 'MONSTER', 65, 84, 42, 9, 'Sói Hoang')],
  },
  elephant: {
    art: ['roman', 'roman'],
    encounter: 'boss-river',
    name: 'Vua Voi',
    attacker: [
      unit('INFANTRY_GUARD', 'FOOT', 180, 243, 40, 17),
      unit('ARCHER_ELITE', 'ARCHER', 220, 80, 38, 8),
      {
        ...unit('HERO', 'HERO', 1, 3800, 300, 45, 'Marcus'),
        heroId: 'review-marcus', mp: 200, maxMp: 200,
        skills: [
          { code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 180, defensePermille: 0, healPermille: 0 },
          { code: 'FIELD_MEDIC', name: 'Quân Y', mp: 60, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 0, healPermille: 150 },
          { code: 'VOLLEY', name: 'Tên Mưa', mp: 50, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 300, defensePermille: 0, healPermille: 0, troop: 'ARCHER' },
        ],
      },
    ],
    defender: [
      unit('ELEPHANT_KING', 'MONSTER', 1, 12500, 280, 60, 'Vua Voi'),
      unit('WILD_ELEPHANT', 'MONSTER', 90, 125, 48, 20, 'Voi Hoang'),
    ],
  },
  'civilization-heroes': {
    art: ['roman', 'roman'],
    terrain: 'plains',
    name: 'Tướng bốn nền văn minh',
    fieldSize: { width: 2400, height: 1400 },
    attacker: [
      ['ROME', 'Marcus'], ['EGYPT', 'Khepri'], ['PERSIA', 'Darius'], ['ZHONGGUO', 'Triệu Vân'],
    ].map(([civilizationCode, name], index): SquadSetup => ({
      ...unit('HERO', 'HERO', 1, 20000, 80, 55, name),
      civilizationCode, heroId: `review-civilization-${index}`, mp: 160, maxMp: 160,
      x: 600 + Math.floor(index / 2) * 430, y: 430 + index % 2 * 330,
      skills: [{ code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 180, defensePermille: 0, healPermille: 0 }],
    })),
    defender: [
      ['ZHONGGUO', 'Quan Vũ'], ['PERSIA', 'Ardashir'], ['EGYPT', 'Ramses'], ['ROME', 'Aurelius'],
    ].map(([civilizationCode, name], index): SquadSetup => ({
      ...unit('HERO', 'HERO', 1, 20000, 80, 55, name),
      civilizationCode, heroId: `review-opponent-${index}`, mp: 160, maxMp: 160,
      x: 1570 + Math.floor(index / 2) * 430, y: 430 + index % 2 * 330,
    })),
  },
  heroes: {
    art: ['zhongguo', 'zhongguo'],
    terrain: 'river',
    name: 'Thành Lạc Dương (Lv.18)',
    attacker: [
      { ...unit('INFANTRY', 'FOOT', 160, 100, 20, 15), x: 660, y: 540 },
      { ...unit('ARCHER', 'ARCHER', 120, 60, 25, 5), x: 480, y: 720 },
      { ...unit('CAVALRY', 'CAVALRY', 60, 150, 30, 10), x: 595, y: 855 },
      {
        code: 'HERO', troopType: 'HERO', quantity: 20, hp: 300, attack: 50, defense: 27, heroId: 'review-hero', name: 'Triệu Vân', mp: 200, maxMp: 200,
        x: 570, y: 690,
        skills: [
          { code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 180, defensePermille: 0, healPermille: 0 },
          { code: 'FIELD_MEDIC', name: 'Quân Y', mp: 60, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 0, healPermille: 150 },
          { code: 'VOLLEY', name: 'Tên Mưa', mp: 50, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 300, defensePermille: 0, healPermille: 0, troop: 'ARCHER' },
          { code: 'IRON_WALL', name: 'Thiết Bích', mp: 50, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 150, healPermille: 0 },
        ],
      },
    ],
    defender: [
      unit('INFANTRY', 'FOOT', 170, 100, 20, 15), unit('PIKE', 'PIKE', 120, 100, 25, 8), unit('ARCHER', 'ARCHER', 110, 60, 25, 5),
      {
        code: 'HERO', troopType: 'HERO', quantity: 20, hp: 250, attack: 45, defense: 22, heroId: 'review-guard', name: 'Hạ Hầu Đôn', mp: 120, maxMp: 120,
        skills: [{ code: 'IRON_WALL', name: 'Thiết Bích', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 150, healPermille: 0 }],
      },
    ],
  },
  cz: {
    art: ['egypt', 'roman'],
    encounter: 'cz-highlands',
    fieldSize: CZ_HIGHLANDS_SIZE,
    name: 'Thành Kamixin',
    attacker: [
      { ...unit('TREBUCHET', 'SIEGE', 35, 260, 30, 15), buildingDamage: 150 },
      unit('INFANTRY_GUARD', 'FOOT', 170, 243, 40, 17),
      unit('ARCHER_ELITE', 'ARCHER', 130, 80, 38, 8),
      unit('CHARIOT', 'CAVALRY', 27, 1125, 225, 75),
      {
        ...unit('HERO', 'HERO', 1, 5100, 300, 55, 'Khepri'),
        heroId: 'kamixin-attacker', mp: 160, maxMp: 160,
        skills: [
          { code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 180, defensePermille: 0, healPermille: 0 },
          { code: 'FIELD_MEDIC', name: 'Quân Y', mp: 60, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 0, healPermille: 150 },
        ],
      },
    ],
    defender: [
      unit('PIKE_GUARD', 'PIKE', 140, 243, 40, 17),
      unit('ARCHER_ELITE', 'ARCHER', 120, 80, 38, 8),
      ...kamixin.towers.map((point, index): SquadSetup => ({
        ...unit('TOWER', 'TOWER', 20, 65, 50, 40, `Tháp canh ${index + 1}`), ...point, structure: 'TOWER',
      })),
      { ...unit('CENTER', 'CENTER', 1, 4500, 0, 60, 'Thành chính Kamixin'), structure: 'CENTER', ...kamixin.keep },
    ],
  },
  siege: {
    art: ['roman', 'roman'],
    encounter: 'terraced-siege',
    fieldSize: { width: 4400, height: 2640 },
    name: 'Thành Lutetia',
    attacker: [
      { ...unit('TREBUCHET', 'SIEGE', 40, 260, 30, 15), buildingDamage: 150, x: 2590, y: 1320 },
      { ...unit('INFANTRY', 'FOOT', 200, 100, 20, 15), x: 2470, y: 1120 },
      { ...unit('ARCHER', 'ARCHER', 150, 60, 25, 5), x: 2270, y: 1280 },
      { ...unit('CAVALRY', 'CAVALRY', 80, 150, 30, 10), x: 2340, y: 1550 },
    ],
    defender: [
      { ...unit('PIKE', 'PIKE', 140, 100, 25, 8), x: 3430, y: 1360 },
      { ...unit('ARCHER', 'ARCHER', 120, 60, 25, 5), x: 3830, y: 1120 },
      // The gate meets the paved causeway; the curtain reaches the north and south map edges.
      ...[[0, 590], [590, 1210], [1210, 1430], [1430, 2050], [2050, 2640]].map(([top, bottom], index) => ({
        code: index === 2 ? 'GATE' : 'WALL', troopType: index === 2 ? 'GATE' : 'WALL', structure: (index === 2 ? 'GATE' : 'WALL') as 'GATE' | 'WALL',
        name: index === 2 ? 'Cổng thành' : `Tường ${index < 2 ? index + 1 : index}`,
        quantity: 1, hp: index === 2 ? 1500 : 2500, attack: 0, defense: 40, x: 3060, y: (top + bottom) / 2, span: (bottom - top) / 2,
      })),
      { code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', name: 'Tháp canh phía bắc', quantity: 20, hp: 50, attack: 50, defense: 40, x: 3155, y: 1160 },
      { code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', name: 'Tháp canh phía nam', quantity: 20, hp: 50, attack: 50, defense: 40, x: 3155, y: 1490 },
      { code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', name: 'Trung tâm Lutetia', quantity: 1, hp: 3000, attack: 0, defense: 60, x: 3960, y: 1330 },
    ],
  },
  outnumbered: {
    art: ['roman', 'roman'],
    encounter: 'camp',
    name: 'Đồn Lính Đánh Thuê (Lv.12)',
    attacker: [unit('INFANTRY', 'FOOT', 60, 100, 20, 15), unit('CAVALRY', 'CAVALRY', 30, 150, 30, 10)],
    defender: [unit('PIKE_ELITE', 'PIKE', 200, 157, 35, 13), unit('ARCHER_ELITE', 'ARCHER', 160, 80, 38, 8), unit('INFANTRY_ELITE', 'FOOT', 180, 157, 30, 18)],
  },
};

// A short approach to the west stair for reviewing movement and the first exchange.
const westApproach = [[875, 1255], [1060, 1250], [940, 1205], [840, 1340], [885, 1310]];
const westGuard = [[1305, 1270], [1490, 1300]];
SCENARIOS['cz-assault'] = {
  ...SCENARIOS.cz,
  attacker: SCENARIOS.cz.attacker.map((s, i) => ({ ...s, x: westApproach[i][0], y: westApproach[i][1] })),
  defender: [
    ...SCENARIOS.cz.defender.map((s, i) => i < westGuard.length ? { ...s, x: westGuard[i][0], y: westGuard[i][1] } : s),
    { ...unit('INFANTRY_GUARD', 'FOOT', 110, 243, 40, 17, 'Cận vệ dự bị'), x: 3710, y: 1400 },
  ],
};

for (const [id, field] of Object.entries(meleeFields)) {
  SCENARIOS[id] = { ...field, art: ['roman', 'roman'], individual: true };
}

let screen: BattlefieldScreen | null = null;
let modal: { destroy(): void } | null = null;

function run() {
  screen?.destroy();
  modal?.destroy();
  screen = modal = null;
  const chosen = SCENARIOS[scenario.value];
  const scenarioName = scenario.selectedOptions[0].text;
  document.body.setAttribute('data-civ', (chosen.art?.[0] ?? 'roman').toUpperCase());
  const size = chosen.fieldSize ?? (chosen.wide ? { width: 3300, height: 1400 } : null);
  const field = size ? { ...rules, ...size, maxTicks: 220 * rules.ticksPerSecond } : rules;
  const place = (squads: SquadSetup[]) => chosen.wide ? squads.map(squad => ({
    ...squad,
    x: squad.x === undefined ? undefined : Math.round(squad.x * field.width / rules.width),
    y: squad.y === undefined ? undefined : Math.round(squad.y * field.height / rules.height),
  })) : squads;
  const setup: BattleSetup = {
    seed: chosen.individual ? 'kamixin-melee-20' : `review-${scenario.value}`, attacker: place(chosen.attacker), defender: place(chosen.defender),
    rules: { ...field, ...(chosen.encounter ? { terrain: chosen.encounter } : {}),
      ...(chosen.encounter === 'cz-highlands' ? { siegeFootprints: true } : {}),
      ...(chosen.individual ? { individualMelee: true, spacing: 38, maxTicks: (chosen.drills ? 900 : 220) * rules.ticksPerSecond } : {}),
      ...(chosen.rally ? { rally: chosen.rally, maxTicks: 60 * rules.ticksPerSecond, strikeDivisor: 2, aggroRadius: 200, spacing: 56 } : {}) },
  };
  const missionCard = (heading: string, copy: string, action: string, next: () => void) => {
    const card = document.createElement('section');
    card.className = 'standard-briefing';
    card.setAttribute('aria-label', heading);
    const terrainUrl = battleAssetUrl('/assets/battle/roman/kamixin-road.webp');
    card.style.backgroundImage = `linear-gradient(90deg,#111a13ee,#11180f77),url("${terrainUrl}")`;
    const panel = document.createElement('div');
    const title = document.createElement('h1');
    const description = document.createElement('p');
    const button = document.createElement('button');
    title.textContent = heading;
    description.textContent = copy;
    button.textContent = action;
    button.onclick = () => { card.remove(); modal = null; next(); };
    panel.append(title, description, button);
    card.append(panel);
    root.append(card);
    modal = { destroy: () => card.remove() };
    button.focus();
  };
  const enter = () => {
    const title = chosen.art && scenario.value !== 'siege' ? `Kết quả trận chiến · ${scenarioName}` : undefined;
    const server = localServer(setup, chosen.name, title, Boolean(chosen.drills));
    screen = new BattlefieldScreen({
      enemyName: chosen.name,
      battle: server.first,
      transport: server.transport,
      artCivilizations: chosen.art,
      terrain: chosen.terrain,
      scrollable: Boolean(size), drills: chosen.drills, reviewTitle: scenarioName,
      onEnd: (_result, report) => {
        screen?.destroy();
        screen = null;
        if (chosen.rally) {
          const win = _result === 'VICTORY';
          missionCard(win ? 'Đã giữ được quân kỳ' : 'Đội kỵ binh mất thế trận',
            win ? 'Bốn kỵ binh đã giữ vững điểm tập kết. Đường tiếp viện qua Kamixin đã mở.' :
              'Cần ít nhất bốn kỵ binh trong vòng cờ suốt bảy giây. Thử vòng qua sườn của đội giáo thủ.',
            'Chơi lại', enter);
          return;
        }
        if (!report) return;
        const result = new BattleResultModal(report, () => { modal = null; });
        modal = result;
        root.appendChild(result.element);
      },
    });
    root.appendChild(screen.element);
  };
  if (chosen.rally) return missionCard('Đoạt quân kỳ', 'Anh chỉ huy tám kỵ binh ở đồng cỏ Kamixin. Đưa ít nhất bốn người đến cờ vàng và giữ trong bảy giây. Đội giáo thủ đang chặn đường.',
    'Vào trận', enter);
  if (start.value === 'battle') return enter();
  const choice = new BattleChoiceModal(chosen.name, Date.now() + 30000, (picked) => {
    modal = null;
    if (picked === 'command') enter();
  });
  modal = choice;
  root.appendChild(choice.element);
}

scenario.addEventListener('change', run);
start.addEventListener('change', run);
document.getElementById('review-restart')!.addEventListener('click', run);
const query = new URLSearchParams(location.search);
const requestedScenario = query.get('scenario');
if (!requestedScenario) scenario.value = 'rider-standard';
else if (Array.from(scenario.options).some(option => option.value === requestedScenario)) scenario.value = requestedScenario;
if (query.get('start') === 'battle') start.value = 'battle';
const toolsToggle = document.getElementById('review-tools')!;
const controls = document.getElementById('review-controls')!;
function showControls(open: boolean) {
  controls.hidden = !open;
  toolsToggle.setAttribute('aria-expanded', String(open));
}
showControls(start.value !== 'battle');
toolsToggle.addEventListener('click', () => showControls(controls.hidden));
run();
