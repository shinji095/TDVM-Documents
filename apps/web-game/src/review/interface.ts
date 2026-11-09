import Phaser from 'phaser';
import { Minimap } from '../ui/components/minimap';
import { cityMinimapViewport } from '../game/scenes/CityScene';
import { BUILDING_LABELS } from '../types/game.types';
import { t } from '../i18n';
import { CityHud } from '../ui/screens/CityHud';
import { LoginScreen } from '../ui/screens/LoginScreen';
import { CivilizationSelectScreen } from '../ui/screens/CivilizationSelectScreen';
import { BattleResultModal } from '../ui/modals/BattleResultModal';
import { ensureEra, loadCivArtKit } from '../game/art/civ-art-kit';
import { IsoMap } from '../game/map/IsoMap';
import { generateCoreTextures } from '../game/textures/generateTextures';
import { eventBus } from '../app/event-bus';
import type { PlacementSystem } from '../game/systems/PlacementSystem';
import type { CityMapTile, InitiateBattleResponse } from '../types/api.types';
import { installReviewApi, type ReviewState } from './interface-api';
import { showToast } from '../ui/components/Toast';

const screen = document.getElementById('review-screen') as HTMLSelectElement;
const civilization = document.getElementById('review-civ') as HTMLSelectElement;
const state = document.getElementById('review-state') as HTMLSelectElement;
const root = document.getElementById('ui-root')!;
let game: Phaser.Game | null = null;
let hud: CityHud | null = null;
let entry: LoginScreen | CivilizationSelectScreen | null = null;
let generation = 0;
let minimap: Minimap | null = null;
const positions: Array<[string, number, number, number]> = [
  ['TOWN_HALL', 4, 4, 2], ['BARRACKS', 1, 1, 2], ['STABLE', 6, 1, 2], ['ARCHERY_RANGE', 1, 6, 2],
  ['WAREHOUSE', 4, 2, 1],
  ['CIVILIAN_HOUSE', 4, 7, 1], ['PRODUCTION_CENTER', 8, 2, 1], ['MILITARY_CENTER', 0, 4, 1],
  ['TAVERN', 8, 4, 1], ['TRADE_POST', 3, 1, 1], ['HOLY_PLACE', 6, 6, 1],
];

function tiles(): CityMapTile[] {
  const result: CityMapTile[] = [];
  for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) {
    const row = positions.find(([, bx, by]) => bx === x && by === y);
    result.push({ gridX: x, gridY: y, terrainType: 'GRASS', isBuildable: !row, building: row ? {
      id: `sample-${row[0]}`, buildingCode: row[0], level: 4, footprint: { width: row[3], height: row[3] }, construction: null,
    } : null });
  }
  return result;
}

function createCity(epoch: number) {
  const civ = civilization.value;
  class ReviewCity extends Phaser.Scene {
    private map!: IsoMap;
    private minimapUpdatedAt = -Infinity;
    update(time: number) {
      if (this.map && minimap && time - this.minimapUpdatedAt >= 50) {
        this.minimapUpdatedAt = time;
        minimap.setViewport(cityMinimapViewport(this.map, this.cameras.main));
      }
    }
    async create() {
      generateCoreTextures(this);
      const kit = await loadCivArtKit(this, civ);
      if (epoch !== generation || !kit) return;
      await ensureEra(this, kit, 'empire');
      if (epoch !== generation) return;
      const map = new IsoMap(this, 10, 10, 0, 0, civ);
      this.map = map;
      map.render(tiles());
      const camera = this.cameras.main;
      if (map.environmentBounds) camera.setBounds(map.environmentBounds.x, map.environmentBounds.y, map.environmentBounds.width, map.environmentBounds.height);
      camera.centerOn(map.mapCenter.x, map.mapCenter.y);
      camera.setZoom(innerWidth < 620 ? .65 : .9);
      hud = new CityHud({ placementSystem: { start: () => showToast('Bản xem trước không thay đổi dữ liệu game.', 'info'), cancel: () => {} } as unknown as PlacementSystem, onReloadCity: () => {} });
      minimap = new Minimap({ label: t('Bản đồ thành phố'), onNavigate: ({ x, y }) => {
        const point = map.gridToScreen(Math.min(9, Math.floor(x * 10)), Math.min(9, Math.floor(y * 10)));
        camera.centerOn(point.x, point.y);
      } });
      minimap.element.dataset.cityMinimap = '';
      minimap.setData({ width: 10, height: 10, markers: tiles().filter(tile => tile.building).map(tile => ({
        x: tile.gridX + tile.building!.footprint!.width / 2,
        y: tile.gridY + tile.building!.footprint!.height / 2,
        color: '#f1e6c8', label: t(BUILDING_LABELS[tile.building!.buildingCode] ?? tile.building!.buildingCode),
      })), viewport: cityMinimapViewport(map, camera) });
      hud?.setCityMinimap(minimap.element);
      document.body.dataset.reviewReady = 'true';
    }
  }
  game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game-container', width: innerWidth, height: innerHeight - 44,
    backgroundColor: '#16241c', scale: { mode: Phaser.Scale.RESIZE }, input: { windowEvents: false }, scene: [ReviewCity] });
}

function battle(): InitiateBattleResponse {
  return { battleId: 'sample-battle', result: 'VICTORY', totalRounds: 6, npcEnemy: { name: 'Trại Thổ Phỉ', level: 10 },
    casualties: { attacker: [{ unitCode: 'INFANTRY', lost: 8 }], defender: [{ unitCode: 'INFANTRY', lost: 120 }] },
    reward: { WOOD: '2500', STONE: '1500', FOOD: '2000', GOLD: '800' }, drops: [{ code: 'CHEST_SMALL', name: 'Rương Nhỏ', quantity: 2 }],
    glory: 120, heroes: [{ id: 'hero-1', name: 'Aurelia', exp: 450, level: 75, leveledUp: false }] } as InitiateBattleResponse;
}

function render() {
  const epoch = ++generation;
  document.body.dataset.reviewReady = 'false';
  minimap?.destroy(); minimap = null;
  hud?.destroy(); hud = null;
  entry?.destroy(); entry = null;
  game?.destroy(true); game = null;
  root.replaceChildren();
  document.body.setAttribute('data-civ', civilization.value);
  installReviewApi(civilization.value, state.value as ReviewState);
  if (screen.value === 'city') createCity(epoch);
  if (screen.value === 'login') entry = new LoginScreen({ onSuccess: () => {} });
  if (screen.value === 'civilizations') entry = new CivilizationSelectScreen({ onSelected: () => {} });
  if (screen.value === 'battle') root.appendChild(new BattleResultModal(battle(), () => { screen.value = 'city'; render(); }).element);
  if (screen.value !== 'city') document.body.dataset.reviewReady = 'true';
}

eventBus.on('building:clicked', ({ buildingId, buildingCode }) => hud?.selectBuilding(buildingId, buildingCode));
eventBus.on('navigate', ({ screen: target }) => { if (target === 'LOGOUT') { screen.value = 'login'; render(); } });
for (const picker of [screen, civilization, state]) picker.addEventListener('change', render);
render();
