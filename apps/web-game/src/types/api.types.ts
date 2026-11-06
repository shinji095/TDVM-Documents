// ============================================================
// Common envelope types
// ============================================================

export interface ApiSuccess<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  meta: { requestId: string; timestamp: string };
}

// ============================================================
// Auth
// ============================================================

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthUser {
  id: string;
  email: string;
  status: string;
  createdAt?: string;
}

export interface AuthPlayer {
  id: string;
  username: string;
  level: number;
  exp: string | number;
  civilizationId: string | null;
  createdAt?: string;
}

export interface RegisterResponse {
  user: AuthUser;
  player: AuthPlayer;
  tokens: AuthTokens;
}

export interface LoginResponse {
  user: AuthUser;
  player: AuthPlayer;
  tokens: AuthTokens;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

// ============================================================
// Player
// ============================================================

export interface PlayerProfile {
  id: string;
  userId: string;
  username: string;
  level: number;
  exp: string | number;
  expRequired: number;
  age: string;
  glory: number;
  civilization: CivilizationSummary | null;
  city: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// Civilization
// ============================================================

export interface CivilizationBonuses {
  construction_time_multiplier?: number;
  constructionTimeMultiplier?: number;
  production_multipliers?: Record<string, number>;
  productionMultipliers?: Record<string, number>;
  unit_attack_multipliers?: Record<string, number>;
  unitAttackMultipliers?: Record<string, number>;
}

export interface CivilizationSummary {
  id: string;
  code: string;
  name: string;
  description?: string;
  bonuses?: CivilizationBonuses;
  isActive?: boolean;
}

export interface CivilizationListResponse {
  civilizations: CivilizationSummary[];
}

export interface SelectCivilizationResponse {
  player: {
    id: string;
    civilizationId: string;
    civilization: { id: string; code: string; name: string };
  };
  city: {
    id: string;
    name: string;
    resources: Record<string, number>;
  };
}

// ============================================================
// City
// ============================================================

export interface CityOverview {
  city: {
    id: string;
    playerId: string;
    name: string;
    mapWidth: number;
    mapHeight: number;
    lastResourceUpdateAt: string;
    createdAt: string;
    updatedAt: string;
  };
  buildingCount: number;
  armySize: number;
}

export interface CityMapBuilding {
  id: string;
  buildingCode: string;
  level: number;
  footprint: { width: number; height: number };
  /** Present while being built or upgraded. Level 0 means a new site still rising. */
  construction: { targetLevel: number; startedAt: string; completesAt: string } | null;
}

export interface CityMapTile {
  gridX: number;
  gridY: number;
  terrainType: string;
  isBuildable: boolean;
  /** In the ring around the city's own ground: room for walls, not for buildings. */
  outer?: boolean;
  building: CityMapBuilding | null;
}

export interface CityMapResponse {
  map: {
    width: number;
    height: number;
    age: string;
    tiles: CityMapTile[];
  };
}

// ============================================================
// Resources
// ============================================================

export interface ResourceEntry {
  resourceCode: 'WOOD' | 'STONE' | 'FOOD' | 'GOLD' | string;
  amount: string | number;
  productionPerHour: number;
  storageCapacity: number;
  productionRemainder: number;
  updatedAt: string;
}

export interface ResourcesResponse {
  resources: ResourceEntry[];
  lastUpdateAt: string;
}

// ============================================================
// Buildings
// ============================================================

export interface BuildingSummary {
  id: string;
  buildingCode: string;
  name: string;
  level: number;
  gridX: number;
  gridY: number;
  footprint: { width: number; height: number };
  status: string;
  productionResource?: string | null;
  productionPerHour?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuildingsListResponse {
  buildings: BuildingSummary[];
}

export interface UpgradeRequirement {
  type: string;
  buildingCode: string;
  requiredLevel: number;
  currentLevel: number;
  met: boolean;
}

export interface BuildingDetailsResponse {
  building: BuildingSummary;
  upgradeInfo: {
    canUpgrade: boolean;
    queueBusy: boolean;
    nextLevel: number;
    cost: Record<string, number>;
    duration: number;
    prerequisites: { met: boolean; requirements: UpgradeRequirement[] };
  } | null;
}

export interface ConstructionQueueEntry {
  id: string;
  buildingId: string | null;
  buildingCode: string;
  buildingName?: string;
  currentLevel?: number;
  targetLevel: number;
  gridX?: number;
  gridY?: number;
  status: string;
  startedAt: string;
  completesAt: string;
  remainingSeconds: number;
}

export interface ConstructionQueueResponse {
  queue: ConstructionQueueEntry | null;
}

export interface BuildBuildingResponse {
  building: BuildingSummary;
  constructionQueue: ConstructionQueueEntry;
  resourcesSpent: Record<string, number>;
  resourcesRemaining: Record<string, number>;
}

// ============================================================
// Army
// ============================================================

export interface ArmyUnitEntry {
  unitCode: string;
  name: string;
  class: string;
  quantity: number;
  stats: { hp: number; attack: number; defense: number };
  updatedAt: string;
}

export interface ArmyResponse {
  units: ArmyUnitEntry[];
  totalSize: number;
  /** Soldiers away on marches, already counted in totalSize. */
  marching: number;
  maxSize: number;
}

export interface TrainingQueueEntry {
  id: string;
  unitCode: string;
  unitName: string;
  quantity: number;
  status: string;
  startedAt: string;
  completesAt: string;
  remainingSeconds: number;
}

export interface TrainingQueueResponse {
  queue: TrainingQueueEntry | null;
}

export interface TrainUnitsResponse {
  trainingQueue: TrainingQueueEntry;
  resourcesSpent: Record<string, number>;
  resourcesRemaining: Record<string, number>;
}

// ============================================================
// World / NPC
// ============================================================

export interface NPCEnemySummary {
  id: string;
  code: string;
  name: string;
  level: number;
  age: string;
  kind: 'CAMP' | 'LAIR';
  glory: number;
  drops: { name: string; chance: number }[];
  /** World map region this camp stands in. */
  region: string | null;
  x: number | null;
  y: number | null;
  distance: number | null;
  secondsOneWay: number | null;
  /** Force of the Age's best troops, split evenly, that wins losing under 30% of its value. */
  recommended: { units: string[]; quantity: number } | null;
  composition: Record<string, number>;
  rewards: Record<string, number>;
  cooldownRemainingSeconds: number;
  createdAt: string;
}

export interface NPCListResponse {
  lairs: { cooldownSeconds: number; usedToday: number; dailyLimit: number } | null;
  enemies: NPCEnemySummary[];
}

export interface NPCUnitComposition {
  unitCode: string;
  unitName: string;
  quantity: number;
  stats: { hp: number; attack: number; defense: number; class: string } | null;
}

export interface NPCDetailsResponse {
  id: string;
  code: string;
  name: string;
  level: number;
  composition: NPCUnitComposition[];
  rewards: Record<string, number>;
  estimatedPower: number;
  createdAt: string;
}

// ============================================================
// Battle
// ============================================================

export interface BattleArmyEntry {
  side: 'ATTACKER' | 'DEFENDER';
  unitCode: string;
  initialQuantity: number;
  casualties: number;
  remainingQuantity: number;
}

export interface BattleRewardEntry {
  wood: string;
  stone: string;
  food: string;
  gold: string;
  exp: string;
  claimedAt?: string;
}

export interface BattleSummary {
  id: string;
  npcEnemy: { id: string; code: string; name: string; level: number };
  result: 'VICTORY' | 'DEFEAT' | 'DRAW';
  totalRounds: number;
  startedAt: string;
  completedAt: string;
  armies: BattleArmyEntry[];
  reward: BattleRewardEntry | null;
}

export interface BattleHistoryResponse {
  battles: BattleSummary[];
}

export interface BattleRoundDetail {
  roundNumber: number;
  attackerState: { totalUnits: number; totalPower: number; units: { code: string; quantity: number }[] };
  defenderState: { totalUnits: number; totalPower: number; units: { code: string; quantity: number }[] };
  damageDetails: Record<string, unknown>;
}

export interface BattleDetailsResponse extends Omit<BattleSummary, 'npcEnemy'> {
  npcEnemy: { id: string; code: string; name: string; level: number; composition: Record<string, number> };
  status: string;
  rounds: BattleRoundDetail[];
}

export interface InitiateBattleResponse {
  battleId: string;
  result: 'VICTORY' | 'DEFEAT' | 'DRAW';
  totalRounds: number;
  npcEnemy: { name: string; level: number };
  casualties: {
    attacker: { unitCode: string; lost: number }[];
    defender: { unitCode: string; lost: number }[];
  };
  reward: Record<string, string> | null;
  drops?: { code: string; name: string; quantity: number }[];
  heroes?: { id: string; name: string; exp: number; level: number; leveledUp: boolean }[];
  /** Set on player-versus-player reports. A defender's report counts them as the attacking side. */
  kind?: 'PLUNDER' | 'DEFENSE' | 'ZONE_WAR' | 'OUTPOST';
  title?: string;
  stolen?: Record<string, string> | null;
  glory?: number;
}

export interface AdminSummary {
  totalUsers: number;
  totalPlayers: number;
  totalCities: number;
  totalBattles: number;
  activeConfigVersion: number | null;
}

export interface AdminPlayerRow {
  id: string;
  username: string;
  level: number;
  exp: string;
  civilization: { code: string; name: string } | null;
  hasCity: boolean;
  cityId: string | null;
  user: { id: string; email: string; status: string; role: string };
  createdAt: string;
}

export interface AdminPlayersResponse {
  players: AdminPlayerRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface AdminPlayerDetail {
  id: string;
  username: string;
  level: number;
  exp: string;
  user: { id: string; email: string; status: string; role: string; createdAt: string };
  civilization: { id: string; code: string; name: string } | null;
  city: {
    id: string;
    name: string;
    mapWidth: number;
    mapHeight: number;
    resources: { resourceCode: string; amount: string }[];
    buildings: { id: string; buildingCode: string; level: number; gridX: number; gridY: number }[];
    armyUnits: { unitCode: string; quantity: number }[];
    activeConstructionQueue: { id: string; buildingCode: string; targetLevel: number; completesAt: string } | null;
    activeTrainingQueue: { id: string; unitCode: string; quantity: number; completesAt: string } | null;
  } | null;
  quests: { questCode: string; status: string; progress: unknown; completedAt: string | null; claimedAt: string | null }[];
  createdAt: string;
}

export interface AdminConfigVersion {
  id: string;
  version: number;
  status: string;
  checksum: string;
  createdAt: string;
  activatedAt: string | null;
}

// ============================================================
// Quest
// ============================================================

export interface QuestProgressEntry {
  type: string;
  current: number;
  target: number;
  completed: boolean;
}

export interface QuestEntry {
  questCode: string;
  name: string;
  description: string;
  type: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CLAIMED';
  progress: QuestProgressEntry[];
  objectives?: unknown[];
  rewards: Record<string, number>;
  completedAt: string | null;
  claimedAt: string | null;
}

export interface QuestListResponse {
  quests: QuestEntry[];
}

export interface ClaimQuestResponse {
  questCode: string;
  rewards: Record<string, number>;
  claimedAt: string;
}
