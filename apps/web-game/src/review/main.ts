import Phaser from 'phaser';
import { eventBus } from '../app/event-bus';
import { ensureEra, ERA_ORDER, loadCivArtKit, type CivArtKit, type EraId } from '../game/art/civ-art-kit';
import { applyPortrait, loadUnitArt, type UnitArt } from '../game/art/unit-art';
import { IsoMap } from '../game/map/IsoMap';
import { generateCoreTextures } from '../game/textures/generateTextures';
import type { CityMapTile } from '../types/api.types';
import { BUILDING_LABELS } from '../types/game.types';

/**
 * Backend-free art review: renders a fixture city through the real IsoMap, so what
 * is reviewed here is exactly what the game draws. Every building appears at once.
 */
const CIVILIZATIONS = ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO'];
const requestedCiv = new URLSearchParams(location.search).get('civ')?.toUpperCase() ?? '';
const CIVILIZATION = CIVILIZATIONS.includes(requestedCiv) ? requestedCiv : 'ROME';
const GRID_SIZE = 10;

const FIXTURE: Array<{ code: string; x: number; y: number; size: number; level?: number; upgrading?: boolean }> = [
  { code: 'TOWN_HALL', x: 4, y: 4, size: 2 },
  { code: 'BARRACKS', x: 1, y: 1, size: 2 },
  { code: 'STABLE', x: 6, y: 1, size: 2, upgrading: true },
  { code: 'ARCHERY_RANGE', x: 1, y: 6, size: 2 },
  { code: 'WAREHOUSE', x: 4, y: 2, size: 1 },
  { code: 'SAWMILL', x: 7, y: 5, size: 1 },
  { code: 'QUARRY', x: 8, y: 7, size: 1 },
  { code: 'GOLD_MINE', x: 6, y: 8, size: 1 },
  { code: 'FARM', x: 4, y: 7, size: 1 },
  { code: 'FARM', x: 5, y: 7, size: 1 },
  { code: 'WAREHOUSE', x: 2, y: 4, size: 1 },
  { code: 'PRODUCTION_CENTER', x: 8, y: 2, size: 1 },
  { code: 'MILITARY_CENTER', x: 0, y: 4, size: 1 },
  // Work in progress: a new site, and an upgrade with scaffolding over a finished building.
  { code: 'WAREHOUSE', x: 7, y: 8, size: 1, level: 0 },
];

function fixtureTiles(): CityMapTile[] {
  const occupied = new Set<string>();
  for (const { x, y, size } of FIXTURE) {
    for (let dx = 0; dx < size; dx++) {
      for (let dy = 0; dy < size; dy++) occupied.add(`${x + dx}:${y + dy}`);
    }
  }
  const tiles: CityMapTile[] = [];
  for (let gridX = 0; gridX < GRID_SIZE; gridX++) {
    for (let gridY = 0; gridY < GRID_SIZE; gridY++) {
      const placed = FIXTURE.find((b) => b.x === gridX && b.y === gridY);
      tiles.push({
        gridX,
        gridY,
        terrainType: 'GRASS',
        isBuildable: !occupied.has(`${gridX}:${gridY}`),
        building: placed
          ? {
              id: `fixture-${placed.code}-${gridX}-${gridY}`,
              buildingCode: placed.code,
              level: placed.level ?? 1,
              footprint: { width: placed.size, height: placed.size },
              construction: placed.level === 0 || placed.upgrading
                ? { targetLevel: 2, startedAt: new Date(Date.now() - 180000).toISOString(), completesAt: new Date(Date.now() + 300000).toISOString() }
                : null,
            }
          : null,
      } as CityMapTile);
    }
  }
  return tiles;
}

const ERA_LABELS: Record<EraId, string> = { dark: 'Dark', feudal: 'Feudal', castle: 'Castle', empire: 'Empire' };

function buildCompareView(kit: CivArtKit) {
  const root = document.getElementById('compare')!;
  const codes = Object.keys(kit.manifest.eras.castle.buildings);
  root.append(document.createElement('div'));
  for (const era of ERA_ORDER) {
    const heading = document.createElement('h2');
    heading.textContent = ERA_LABELS[era];
    root.append(heading);
  }
  for (const code of codes) {
    const label = document.createElement('strong');
    label.textContent = BUILDING_LABELS[code] ?? code;
    root.append(label);
    for (const era of ERA_ORDER) {
      const sprite = kit.manifest.eras[era].buildings[code];
      const image = document.createElement('img');
      if (sprite) image.src = `${kit.baseUrl}${sprite.file}`;
      image.alt = `${label.textContent} ${ERA_LABELS[era]}`;
      image.loading = 'lazy';
      root.append(image);
    }
  }
}

const LINE_LABELS: Record<UnitArt['line'], string> = {
  foot: 'Bộ binh (Peltast)',
  pike: 'Giáo binh (Pikeman)',
  archer: 'Cung thủ (Archer)',
  cavalry: 'Kỵ binh (Cavalry)',
  special: 'Đơn vị đặc biệt (T5)',
};
const PORTRAIT_SIZE = 170;

async function buildUnitsView() {
  const root = document.getElementById('units')!;
  const units = await loadUnitArt(CIVILIZATION);
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Thông số tham khảo theo danh mục hình; số liệu trong game do máy chủ quyết định. Dấu — là chưa có dữ liệu.';
  root.append(note);
  for (const line of Object.keys(LINE_LABELS) as UnitArt['line'][]) {
    const heading = document.createElement('h2');
    heading.textContent = LINE_LABELS[line];
    root.append(heading);
    for (const unit of units.filter((candidate) => candidate.line === line)) {
      const card = document.createElement('article');
      card.className = 'unit-card';
      const portrait = document.createElement('div');
      portrait.className = 'portrait';
      applyPortrait(portrait, CIVILIZATION, unit, PORTRAIT_SIZE);
      const name = document.createElement('strong');
      name.textContent = unit.name;
      const tier = document.createElement('small');
      tier.textContent = unit.tier <= 4 ? `Cấp ${unit.tier} · ${unit.tierName}` : 'Cấp 5 · Đặc biệt';
      const stats = document.createElement('dl');
      const rows: Array<[string, number | string | null]> = [
        ['HP', unit.stats.hp], ['ATK', unit.stats.attack], ['DEF', unit.stats.defense], ['Tầm', unit.stats.range], ['Tốc', unit.stats.speed],
      ];
      for (const [label, value] of rows) {
        const term = document.createElement('dt');
        term.textContent = label;
        term.style.gridRow = '1';
        const detail = document.createElement('dd');
        detail.textContent = value === null ? '—' : String(value);
        detail.style.gridRow = '2';
        stats.append(term, detail);
      }
      card.append(portrait, name, tier, stats);
      root.append(card);
    }
  }
}

class ArtReviewScene extends Phaser.Scene {
  private isoMap: IsoMap | null = null;

  update() {
    this.isoMap?.tickConstruction();
  }

  private setupEraControls(kit: CivArtKit, isoMap: IsoMap) {
    const civPicker = document.getElementById('civ') as HTMLSelectElement;
    civPicker.value = CIVILIZATION;
    civPicker.addEventListener('change', () => {
      location.search = `?civ=${civPicker.value.toLowerCase()}&era=${kit.era}`;
    });
    const container = document.getElementById('eras')!;
    const compare = document.getElementById('compare')!;
    const unitsView = document.getElementById('units')!;
    const buttons = new Map<EraId | 'compare' | 'units', HTMLButtonElement>();
    const press = (active: EraId | 'compare' | 'units') => {
      buttons.forEach((button, id) => button.setAttribute('aria-pressed', String(id === active)));
      compare.hidden = active !== 'compare';
      unitsView.hidden = active !== 'units';
    };
    for (const era of ERA_ORDER) {
      const button = document.createElement('button');
      button.textContent = ERA_LABELS[era];
      button.addEventListener('click', async () => {
        await ensureEra(this, kit, era);
        isoMap.render(fixtureTiles());
        press(era);
      });
      buttons.set(era, button);
      container.append(button);
    }
    const compareButton = document.createElement('button');
    compareButton.textContent = 'So sánh';
    compareButton.addEventListener('click', () => press('compare'));
    buttons.set('compare', compareButton);
    container.append(compareButton);
    const unitsButton = document.createElement('button');
    unitsButton.textContent = 'Binh lính';
    unitsButton.addEventListener('click', () => press('units'));
    buttons.set('units', unitsButton);
    container.append(unitsButton);
    press(new URLSearchParams(location.search).get('view') === 'units' ? 'units' : kit.era);
  }

  async create() {
    generateCoreTextures(this);
    const kit = await loadCivArtKit(this, CIVILIZATION);
    if (!kit) return;
    const requested = new URLSearchParams(location.search).get('era') as EraId | null;
    await ensureEra(this, kit, requested && ERA_ORDER.includes(requested) ? requested : 'empire');

    const isoMap = new IsoMap(this, GRID_SIZE, GRID_SIZE, 0, 0, CIVILIZATION);
    isoMap.render(fixtureTiles());
    this.isoMap = isoMap;
    this.setupEraControls(kit, isoMap);
    buildCompareView(kit);
    void buildUnitsView();

    const camera = this.cameras.main;
    const bounds = isoMap.environmentBounds;
    if (bounds) camera.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
    camera.centerOn(isoMap.mapCenter.x, isoMap.mapCenter.y);

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown) return;
      camera.scrollX -= (pointer.x - pointer.prevPosition.x) / camera.zoom;
      camera.scrollY -= (pointer.y - pointer.prevPosition.y) / camera.zoom;
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      camera.setZoom(Phaser.Math.Clamp(camera.zoom - dy * 0.001, 0.7, 1.8));
    });

    const grid = this.add.graphics().setDepth(1500).setVisible(false);
    grid.lineStyle(1, 0xffffff, 0.55);
    for (let i = 0; i <= GRID_SIZE; i++) {
      const a = isoMap.gridToScreen(i - 0.5, -0.5);
      const b = isoMap.gridToScreen(i - 0.5, GRID_SIZE - 0.5);
      const c = isoMap.gridToScreen(-0.5, i - 0.5);
      const d = isoMap.gridToScreen(GRID_SIZE - 0.5, i - 0.5);
      grid.lineBetween(a.x, a.y, b.x, b.y);
      grid.lineBetween(c.x, c.y, d.x, d.y);
    }
    const toggle = document.getElementById('toggle-grid')!;
    toggle.addEventListener('click', () => {
      grid.setVisible(!grid.visible);
      toggle.setAttribute('aria-pressed', String(grid.visible));
    });

    eventBus.on('building:clicked', ({ buildingCode }) => {
      document.getElementById('selected')!.textContent = BUILDING_LABELS[buildingCode] ?? buildingCode;
    });
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: window.innerWidth,
  height: window.innerHeight,
  parent: 'game-container',
  backgroundColor: '#2e5a1c',
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [ArtReviewScene],
});

