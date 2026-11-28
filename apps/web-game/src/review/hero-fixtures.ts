import config from '../../../../docs/GAME_CONFIG.seed.json';
import type { Hero, HeroOverview, SkillGroup } from '../services/api/hero-api';

const names: Record<string, string[]> = {
  ROME: ['Aurelia', 'Marcus', 'Valeria', 'Cassius', 'Livia', 'Octavian'],
  EGYPT: ['Nefertari', 'Ramesses', 'Merit', 'Khafra', 'Neith', 'Amenhotep'],
  PERSIA: ['Artemisia', 'Darius', 'Atossa', 'Rostam', 'Pantea', 'Cyrus'],
  ZHONGGUO: ['Mộc Lan', 'Quan Vũ', 'Tôn Thượng Hương', 'Trương Phi', 'Hoàng Nguyệt Anh', 'Triệu Vân'],
};
const slots = { HELM: 'Mũ', ARMOR: 'Giáp', BELT: 'Đai', PANTS: 'Hộ chân', BOOTS: 'Giày', EARRING: 'Khuyên', NECKLACE: 'Dây chuyền', RING: 'Nhẫn', GLOVES: 'Găng', WEAPON: 'Vũ khí' };

// Choose fixture names that exercise every real name-to-portrait mapping, not six copies.
function nameForPortrait(name: string, face: number) {
  for (let suffix = 0; ; suffix++) {
    const candidate = suffix ? `${name} ${suffix}` : name;
    let hash = 0;
    for (const char of candidate) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    if (hash % 3 === face) return candidate;
  }
}

export function makeOverview(civ: string): HeroOverview {
  const heroes: Hero[] = names[civ].map((name, index) => ({
    id: `review-${index}`, name: index ? nameForPortrait(name, Math.floor(index / 2)) : name, gender: index % 2 ? 'MALE' : 'FEMALE',
    rarity: index < 3 ? 'PURPLE' : 'BLUE', rarityName: index < 3 ? 'Tím' : 'Lam', isMain: index === 0,
    level: 75, exp: 39825655, expToNext: 43000000,
    base: { power: 438, command: 47, physique: 418, intelligence: 53 },
    attributes: { power: 1492, command: 47, physique: 1235, intelligence: 53 }, unspent: 0,
    equipment: Object.fromEntries(Object.keys(slots).map(slot => [slot, `${slot}_P`])),
    troops: {}, troopSlots: [], capacity: 2784, bonus: { attack: .3, hp: .2, defense: .25 }, foodDiscount: .1,
    busy: false, woundedSeconds: 0, lairRestSeconds: 0,
    vitals: { hp: 14326, maxHp: 14326, mp: 2239, maxMp: 2239 }, regenPerHour: .05,
    skills: [{ code: 'CHARGE', level: 3 }, { code: 'IRON_WALL', level: 2 }, null, null, null, null],
    passives: { march_speed: 0, food: 0, loot: 0, capacity: 0 }, skillSlotsOpen: 6,
    belt: [{ code: 'HP_1', quantity: 10 }, { code: 'MP_1', quantity: 26 }, null, null, null, null],
  }));
  const numericValues = (values: Record<string, number | undefined>) =>
    Object.fromEntries(Object.entries(values).filter((pair): pair is [string, number] => typeof pair[1] === 'number'));
  heroes.forEach((hero, index) => {
    const sets = config.heroes.equipment_sets;
    const selected = sets[index % sets.length];
    hero.level = 80;
    Object.assign(hero.equipment, Object.fromEntries(Object.entries(selected.pieces).slice(0, index === 5 ? 10 : 4)));
    hero.equipmentSets = sets.map(set => {
      const pieces = Object.fromEntries(Object.entries(set.pieces).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
      const count = Object.entries(pieces).filter(([slot, code]) => hero.equipment[slot] === code).length;
      return { ...set, pieces, count, tiers: set.tiers.map(tier => ({
        description: 'description' in tier ? tier.description : undefined, count: tier.count, bonus: numericValues(tier.bonus), active: count >= tier.count,
      })) };
    });
  });
  const equipment = config.items.definitions.flatMap(item =>
    item.kind === 'EQUIPMENT' && item.slot && item.rarity && item.level && item.bonus
      ? [{ code: item.code, name: item.name, slot: item.slot, level: item.level, rarity: item.rarity,
          specialty: item.specialty, description: item.description, quantity: 1, bonus: numericValues(item.bonus) }]
      : []);
  return {
    heroes, tavern: { level: 3, slots: 8 }, offers: [
      { offerKey: 'o1', name: 'Scipio', gender: 'MALE', rarity: 'PURPLE', rarityName: 'Tím', pointsPerLevel: 5, gold: 12000, attributes: { power: 62, command: 55, physique: 48, intelligence: 40 } },
      { offerKey: 'o2', name: 'Claudia', gender: 'FEMALE', rarity: 'BLUE', rarityName: 'Lam', pointsPerLevel: 4, gold: 6000, attributes: { power: 40, command: 44, physique: 38, intelligence: 52 } },
      { offerKey: 'o3', name: 'Fabius', gender: 'MALE', rarity: 'BLUE', rarityName: 'Lam', pointsPerLevel: 4, gold: 5500, attributes: { power: 47, command: 36, physique: 50, intelligence: 33 } },
      { offerKey: 'o4', name: 'Julia', gender: 'FEMALE', rarity: 'GREEN', rarityName: 'Lục', pointsPerLevel: 3, gold: 2500, attributes: { power: 30, command: 28, physique: 32, intelligence: 35 } },
      { offerKey: 'o5', name: 'Brutus', gender: 'MALE', rarity: 'WHITE', rarityName: 'Bạch', pointsPerLevel: 2, gold: 800, attributes: { power: 22, command: 20, physique: 25, intelligence: 18 } },
    ], nextOffersInSeconds: 300,
    equipment, slots,
    items: Object.fromEntries(equipment.map(item => [item.code, item])),
    inventory: [], skills: Object.fromEntries(config.heroes.skills.map(skill => [skill.code, { ...skill, group: skill.group as SkillGroup, effect: numericValues(skill.effect) }])),
    skillSlots: config.heroes.skill_slots,
    skillGroups: config.heroes.skill_groups,
    skillRules: { maxLevel: config.heroes.skill_max_level, levelStep: config.heroes.skill_level_step,
      mpPerLevel: config.heroes.skill_mp_per_level }, beltSize: 6, beltStack: 99,
    potions: { HP_1: { name: 'Bình máu', restore: { hp: 500 } }, MP_1: { name: 'Bình mana', restore: { mp: 500 } } },
    rules: { pointsPerLevel: { PURPLE: 5, BLUE: 4 }, capacityPerCommand: 50, baseCapacity: 434, maxPerMarch: 1, troopSlots: 6, troopSlotMax: 999 },
  };
}

