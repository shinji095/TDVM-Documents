import {
  ATTACKER, DEFENDER, DEFAULT_RULES, createBattle, outcomeOf, resumeBattle, stateHash, step,
  type BattleSetup, type BattleState, type Command, type SquadSetup,
} from '@tdvm/battle-engine';
import type { BattleTransport, Checkpoint } from '../game/battle/battle-session';
import { BattlefieldScreen } from '../ui/screens/BattlefieldScreen';
import { BattleChoiceModal } from '../ui/modals/BattleChoiceModal';
import { BattleResultModal } from '../ui/modals/BattleResultModal';
import type { InitiateBattleResponse } from '../types/api.types';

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
const SCENARIOS: Record<string, { name: string; attacker: SquadSetup[]; defender: SquadSetup[] }> = {
  mixed: {
    name: 'Trại Cướp Đồi Sói (Lv.6)',
    attacker: [unit('INFANTRY', 'FOOT', 160, 100, 20, 15), unit('PIKE', 'PIKE', 120, 100, 25, 8), unit('ARCHER', 'ARCHER', 140, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 60, 150, 30, 10)],
    defender: [unit('INFANTRY', 'FOOT', 150, 100, 20, 15), unit('ARCHER', 'ARCHER', 120, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 70, 150, 30, 10), unit('WILD_WOLF', 'MONSTER', 90, 84, 42, 9, 'Sói Hoang')],
  },
  small: {
    name: 'Bầy Heo Rừng (Lv.1)',
    attacker: [unit('INFANTRY', 'FOOT', 40, 100, 20, 15), unit('ARCHER', 'ARCHER', 30, 60, 25, 5)],
    defender: [unit('SMALL_BOAR', 'MONSTER', 45, 49, 40, 6, 'Heo Rừng Nhỏ')],
  },
  heroes: {
    name: 'Thành Lạc Dương (Lv.18)',
    attacker: [
      unit('INFANTRY', 'FOOT', 160, 100, 20, 15), unit('ARCHER', 'ARCHER', 120, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 60, 150, 30, 10),
      {
        code: 'HERO', troopType: 'HERO', quantity: 20, hp: 300, attack: 50, defense: 27, heroId: 'review-hero', name: 'Triệu Vân', mp: 150, maxMp: 180,
        skills: [
          { code: 'CHARGE', name: 'Xung Phong', mp: 40, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 180, defensePermille: 0, healPermille: 0 },
          { code: 'FIELD_MEDIC', name: 'Quân Y', mp: 100, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 0, defensePermille: 0, healPermille: 150 },
          { code: 'VOLLEY', name: 'Tên Mưa', mp: 60, cooldownTicks: 300, durationTicks: 150, radius: 250, attackPermille: 300, defensePermille: 0, healPermille: 0, troop: 'ARCHER' },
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
  siege: {
    name: 'Thành Lutetia',
    attacker: [
      { ...unit('TREBUCHET', 'SIEGE', 40, 260, 30, 15), buildingDamage: 150 },
      unit('INFANTRY', 'FOOT', 200, 100, 20, 15), unit('ARCHER', 'ARCHER', 150, 60, 25, 5), unit('CAVALRY', 'CAVALRY', 80, 150, 30, 10),
    ],
    defender: [
      unit('PIKE', 'PIKE', 140, 100, 25, 8), unit('ARCHER', 'ARCHER', 120, 60, 25, 5),
      // The wall at x 1400 in five stretches, the gate in the middle, as siegeStructures lays it out.
      ...[0, 1, 2, 3, 4].map((index) => ({
        code: index === 2 ? 'GATE' : 'WALL', troopType: index === 2 ? 'GATE' : 'WALL', structure: (index === 2 ? 'GATE' : 'WALL') as 'GATE' | 'WALL',
        name: index === 2 ? 'Cổng thành' : `Tường ${index < 2 ? index + 1 : index}`,
        quantity: 1, hp: index === 2 ? 1500 : 2500, attack: 0, defense: 40, x: 1400, y: 120 + index * 240, span: 120,
      })),
      { code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', name: 'Tháp canh 1', quantity: 20, hp: 50, attack: 50, defense: 40, x: 1560, y: 400 },
      { code: 'TOWER', troopType: 'TOWER', structure: 'TOWER', name: 'Tháp canh 2', quantity: 20, hp: 50, attack: 50, defense: 40, x: 1560, y: 800 },
      { code: 'CENTER', troopType: 'CENTER', structure: 'CENTER', name: 'Trung tâm Lutetia', quantity: 1, hp: 3000, attack: 0, defense: 60, x: 1880, y: 600 },
    ],
  },
  outnumbered: {
    name: 'Đồn Lính Đánh Thuê (Lv.12)',
    attacker: [unit('INFANTRY', 'FOOT', 60, 100, 20, 15), unit('CAVALRY', 'CAVALRY', 30, 150, 30, 10)],
    defender: [unit('PIKE_ELITE', 'PIKE', 200, 157, 35, 13), unit('ARCHER_ELITE', 'ARCHER', 160, 80, 38, 8), unit('INFANTRY_ELITE', 'FOOT', 180, 157, 30, 18)],
  },
};

/** Plays the API: keeps its own copy of the battle and only moves it by replaying what it is sent. */
function localServer(setup: BattleSetup, name: string): { first: Checkpoint & { deadlineAt: string }; transport: BattleTransport } {
  let state: BattleState = createBattle(setup);
  let done = false;
  const report = (): InitiateBattleResponse => {
    const outcome = outcomeOf(state);
    const lost = (side: typeof outcome.attacker) => side.units.map((entry) => ({ unitCode: entry.code, lost: entry.lost }));
    return {
      battleId: 'review', result: outcome.result, totalRounds: 0, npcEnemy: { name, level: 0 },
      casualties: { attacker: lost(outcome.attacker), defender: lost(outcome.defender) },
      reward: outcome.result === 'VICTORY' ? { wood: '1200', food: '900', gold: '150' } : null,
    };
  };
  const reply = (): Checkpoint => ({ status: done ? 'DONE' : 'OPEN', tick: state.tick, hash: stateHash(state), result: state.result, state: structuredClone(state), report: done ? report() : null });
  const lag = <T>(value: T) => new Promise<T>((resolve) => window.setTimeout(() => resolve(value), 120));
  return {
    first: { ...reply(), deadlineAt: new Date(Date.now() + (setup.rules.maxTicks / setup.rules.ticksPerSecond + 20) * 1000).toISOString() },
    transport: {
      async checkpoint(commands, uptoTick, handOver) {
        while (!state.result && state.tick < uptoTick) {
          const now = commands.filter((entry) => entry.tick === state.tick).map(({ tick: _tick, ...order }) => ({ side: ATTACKER, ...order }) as Command);
          step(state, now, [DEFENDER]);
        }
        if (handOver && !state.result) state = resumeBattle(state, [], { auto: [ATTACKER, DEFENDER] });
        if (state.result) done = true;
        return lag(reply());
      },
      reload: async () => lag(reply()),
    },
  };
}

let screen: BattlefieldScreen | null = null;
let modal: { destroy(): void } | null = null;

function run() {
  screen?.destroy();
  modal?.destroy();
  screen = modal = null;
  const chosen = SCENARIOS[scenario.value];
  const setup: BattleSetup = { seed: `review-${scenario.value}`, attacker: chosen.attacker, defender: chosen.defender, rules };
  const enter = () => {
    const server = localServer(setup, chosen.name);
    screen = new BattlefieldScreen({
      enemyName: chosen.name,
      battle: server.first,
      transport: server.transport,
      onEnd: (_result, report) => {
        screen?.destroy();
        screen = null;
        if (!report) return;
        const result = new BattleResultModal(report, () => { modal = null; });
        modal = result;
        root.appendChild(result.element);
      },
    });
    root.appendChild(screen.element);
  };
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
if (query.get('scenario') && SCENARIOS[query.get('scenario')!]) scenario.value = query.get('scenario')!;
if (query.get('start') === 'battle') start.value = 'battle';
run();
