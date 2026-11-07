import Phaser from 'phaser';
import type { CivilizationVisualTheme } from '../themes/civilization-theme';
import { themeTexturePrefix } from '../themes/civilization-theme';

export const TILE_WIDTH = 128;
export const TILE_HEIGHT = 64;

export const SMOKE_PUFF_TEXTURE = 'fx-smoke-puff';

export const BUILDING_FOOTPRINTS: Record<string, { width: number; height: number }> = {
  TOWN_HALL: { width: 2, height: 2 },
  SAWMILL: { width: 1, height: 1 },
  QUARRY: { width: 1, height: 1 },
  FARM: { width: 1, height: 1 },
  GOLD_MINE: { width: 1, height: 1 },
  BARRACKS: { width: 2, height: 2 },
  ARCHERY_RANGE: { width: 2, height: 2 },
  STABLE: { width: 2, height: 2 },
  WAREHOUSE: { width: 1, height: 1 },
  PRODUCTION_CENTER: { width: 1, height: 1 },
  MILITARY_CENTER: { width: 1, height: 1 },
  CASTLE: { width: 2, height: 2 },
  ARSENAL: { width: 2, height: 2 },
  TAVERN: { width: 1, height: 1 },
  CIVILIAN_HOUSE: { width: 1, height: 1 },
  TRADE_POST: { width: 1, height: 1 },
  HOLY_PLACE: { width: 1, height: 1 },
  WALL: { width: 1, height: 1 },
  WATCH_TOWER: { width: 1, height: 1 },
  GATE: { width: 1, height: 1 },
};

function diamondTexture(scene: Phaser.Scene, key: string, fill: number, accent: number, alpha = 1) {
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.fillStyle(fill, alpha);
  graphics.lineStyle(0.45, accent, 0.16);
  graphics.beginPath();
  graphics.moveTo(TILE_WIDTH / 2, 0);
  graphics.lineTo(TILE_WIDTH, TILE_HEIGHT / 2);
  graphics.lineTo(TILE_WIDTH / 2, TILE_HEIGHT);
  graphics.lineTo(0, TILE_HEIGHT / 2);
  graphics.closePath();
  graphics.fillPath();
  graphics.strokePath();
  graphics.generateTexture(key, TILE_WIDTH, TILE_HEIGHT);
  graphics.destroy();
}

function terrainTexture(scene: Phaser.Scene, key: string, fill: number, accent: number, salt: number) {
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.fillStyle(fill, 1);
  graphics.beginPath();
  graphics.moveTo(TILE_WIDTH / 2, 0);
  graphics.lineTo(TILE_WIDTH, TILE_HEIGHT / 2);
  graphics.lineTo(TILE_WIDTH / 2, TILE_HEIGHT);
  graphics.lineTo(0, TILE_HEIGHT / 2);
  graphics.closePath();
  graphics.fillPath();
  graphics.lineStyle(1, accent, 0.2);
  for (let i = 0; i < 3; i++) {
    const x = 18 + ((salt * 17 + i * 19) % 40);
    const y = 11 + ((salt * 7 + i * 9) % 17);
    graphics.lineBetween(x, y, x + 2, y - 3);
    graphics.lineBetween(x + 2, y - 3, x + 4, y);
  }
  graphics.generateTexture(key, TILE_WIDTH, TILE_HEIGHT);
  graphics.destroy();
}

function buildingTexture(
  scene: Phaser.Scene,
  key: string,
  footprint: { width: number; height: number },
  theme: CivilizationVisualTheme,
  buildingCode: string,
) {
  const groundWidth = (footprint.width + footprint.height) * (TILE_WIDTH / 2) * 0.9;
  const groundHeight = (footprint.width + footprint.height) * (TILE_HEIGHT / 2) * 0.9;
  const width = Math.max(TILE_WIDTH, Math.ceil(groundWidth + 28));
  const height = Math.ceil(groundHeight + 94);
  const centerX = width / 2;
  const groundY = height - 16;
  const wallBottom = groundY - groundHeight * 0.25;
  const roofY = wallBottom - (buildingCode === 'TOWN_HALL' ? 58 : 46);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  g.fillStyle(theme.shadow, 0.36);
  g.fillEllipse(centerX, groundY + 5, groundWidth, Math.max(10, groundHeight * 0.38));
  g.fillStyle(theme.stone, 1);
  g.lineStyle(1, theme.shadow, 0.7);
  g.beginPath();
  g.moveTo(centerX, groundY - groundHeight / 2);
  g.lineTo(centerX + groundWidth / 2, groundY - groundHeight / 4);
  g.lineTo(centerX, groundY);
  g.lineTo(centerX - groundWidth / 2, groundY - groundHeight / 4);
  g.closePath();
  g.fillPath();
  g.strokePath();

  const leftWall = Phaser.Display.Color.ValueToColor(theme.wall).darken(14).color;
  const rightWall = Phaser.Display.Color.ValueToColor(theme.wall).darken(34).color;
  g.fillStyle(leftWall, 1);
  g.beginPath();
  g.moveTo(centerX - groundWidth * 0.3, roofY + 24);
  g.lineTo(centerX, roofY + 40);
  g.lineTo(centerX, wallBottom);
  g.lineTo(centerX - groundWidth * 0.3, wallBottom - 16);
  g.closePath();
  g.fillPath();
  g.fillStyle(rightWall, 1);
  g.beginPath();
  g.moveTo(centerX, roofY + 40);
  g.lineTo(centerX + groundWidth * 0.3, roofY + 24);
  g.lineTo(centerX + groundWidth * 0.3, wallBottom - 16);
  g.lineTo(centerX, wallBottom);
  g.closePath();
  g.fillPath();

  g.fillStyle(theme.roof, 1);
  g.lineStyle(1.4, theme.shadow, 0.8);
  g.beginPath();
  g.moveTo(centerX, roofY);
  g.lineTo(centerX + groundWidth * 0.38, roofY + 25);
  g.lineTo(centerX, roofY + 48);
  g.lineTo(centerX - groundWidth * 0.38, roofY + 25);
  g.closePath();
  g.fillPath();
  g.strokePath();

  // Building silhouette: each gameplay building gets a recognizable profile
  // before the civilization-specific trim is applied.
  g.fillStyle(theme.trim, 0.92);
  if (buildingCode === 'TOWN_HALL') {
    g.fillRect(centerX - 5, roofY - 22, 10, 25);
    g.fillTriangle(centerX, roofY - 36, centerX - 9, roofY - 20, centerX + 9, roofY - 20);
  } else if (buildingCode === 'BARRACKS') {
    g.fillRect(centerX - groundWidth * 0.28, roofY + 42, groundWidth * 0.56, 5);
    g.fillRect(centerX - groundWidth * 0.25, roofY + 48, 5, 16);
    g.fillRect(centerX + groundWidth * 0.2, roofY + 48, 5, 16);
  } else if (buildingCode === 'ARCHERY_RANGE') {
    g.lineStyle(3, theme.trim, 0.9);
    g.beginPath();
    g.arc(centerX, roofY + 28, 18, Math.PI, Math.PI * 2);
    g.strokePath();
    g.lineBetween(centerX - 17, roofY + 28, centerX + 17, roofY + 28);
  } else if (buildingCode === 'STABLE') {
    g.fillRect(centerX - 4, roofY + 31, 8, 24);
    g.fillStyle(theme.roof, 1);
    g.fillTriangle(centerX, roofY + 21, centerX - 12, roofY + 34, centerX + 12, roofY + 34);
  } else if (buildingCode === 'FARM') {
    g.lineStyle(2, theme.trim, 0.85);
    for (let row = 0; row < 3; row++) {
      g.lineBetween(centerX - 14, groundY - 9 - row * 4, centerX + 14, groundY - 9 - row * 4);
    }
  } else if (buildingCode === 'SAWMILL') {
    g.lineStyle(3, theme.trim, 0.9);
    g.lineBetween(centerX - 15, roofY + 48, centerX + 12, roofY + 20);
    g.lineBetween(centerX - 8, roofY + 52, centerX + 18, roofY + 26);
  } else if (buildingCode === 'QUARRY' || buildingCode === 'GOLD_MINE') {
    g.lineStyle(3, theme.trim, 0.85);
    g.lineBetween(centerX - 18, roofY + 37, centerX + 18, roofY + 37);
    g.lineBetween(centerX - 13, roofY + 25, centerX - 13, roofY + 53);
    g.lineBetween(centerX + 13, roofY + 25, centerX + 13, roofY + 53);
  } else if (buildingCode === 'WAREHOUSE') {
    g.fillRect(centerX - 10, roofY + 33, 20, 8);
    g.fillRect(centerX - 10, roofY + 45, 20, 8);
  }

  // Civilization-specific architectural signature.
  if (theme.code === 'ROME') {
    g.fillStyle(theme.trim, 1);
    g.fillRect(centerX - groundWidth * 0.24, roofY + 28, 4, 27);
    g.fillRect(centerX + groundWidth * 0.2, roofY + 28, 4, 27);
  } else if (theme.code === 'EGYPT') {
    g.fillStyle(theme.trim, 1);
    g.beginPath();
    g.moveTo(centerX, roofY - 13);
    g.lineTo(centerX + 7, roofY + 5);
    g.lineTo(centerX - 7, roofY + 5);
    g.closePath();
    g.fillPath();
  } else if (theme.code === 'PERSIA') {
    g.fillStyle(theme.trim, 1);
    g.fillEllipse(centerX, roofY + 23, groundWidth * 0.2, 16);
  } else {
    g.fillStyle(theme.trim, 1);
    g.fillTriangle(centerX, roofY - 12, centerX - 9, roofY + 7, centerX + 9, roofY + 7);
  }

  g.fillStyle(theme.shadow, 0.9);
  g.fillRect(centerX - 5, wallBottom - 25, 10, 25);
  g.fillStyle(theme.trim, 0.9);
  g.fillRect(centerX - groundWidth * 0.21, roofY + 39, 7, 7);
  g.fillRect(centerX + groundWidth * 0.14, roofY + 39, 7, 7);
  g.generateTexture(key, width, height);
  g.destroy();
}

function decorationTextures(scene: Phaser.Scene, theme: CivilizationVisualTheme) {
  const prefix = themeTexturePrefix(theme);
  const tree = scene.make.graphics({ x: 0, y: 0 }, false);
  tree.fillStyle(theme.shadow, 0.28);
  tree.fillEllipse(24, 43, 34, 8);
  tree.fillStyle(theme.decoration.tree, 1);
  tree.fillRect(21, 25, 6, 16);
  tree.fillStyle(theme.decoration.leaf, 1);
  tree.fillCircle(16, 22, 12);
  tree.fillCircle(30, 19, 14);
  tree.fillCircle(23, 10, 12);
  tree.generateTexture(`${prefix}-tree`, 48, 48);
  tree.destroy();

  const rock = scene.make.graphics({ x: 0, y: 0 }, false);
  rock.fillStyle(theme.shadow, 0.25);
  rock.fillEllipse(20, 27, 30, 7);
  rock.fillStyle(theme.decoration.rock, 1);
  rock.beginPath();
  rock.moveTo(4, 25); rock.lineTo(10, 10); rock.lineTo(24, 5); rock.lineTo(36, 13); rock.lineTo(32, 26); rock.closePath();
  rock.fillPath();
  rock.generateTexture(`${prefix}-rock`, 40, 32);
  rock.destroy();
}

export function generateCivilizationTextures(scene: Phaser.Scene, theme: CivilizationVisualTheme) {
  const prefix = themeTexturePrefix(theme);
  for (const [index, color] of theme.terrain.entries()) {
    terrainTexture(scene, `${prefix}-terrain-${index}`, color, theme.terrainAccent, index + theme.code.length);
  }
  diamondTexture(scene, `${prefix}-hover`, theme.terrainAccent, theme.trim, 0.85);
  diamondTexture(scene, `${prefix}-selected`, theme.trim, 0xffffff, 0.75);
  Object.entries(BUILDING_FOOTPRINTS).forEach(([code, footprint]) => {
    const key = `${prefix}-building-${code}`;
    if (!scene.textures.exists(key)) {
      buildingTexture(scene, key, footprint, theme, code);
    }
  });
  decorationTextures(scene, theme);
  effectTextures(scene, theme);
}

function effectTextures(scene: Phaser.Scene, theme: CivilizationVisualTheme) {
  const prefix = themeTexturePrefix(theme);
  if (!scene.textures.exists(`${prefix}-smoke`)) {
    const smoke = scene.make.graphics({ x: 0, y: 0 }, false);
    smoke.fillStyle(0xf4e8ca, 0.28);
    smoke.fillCircle(12, 24, 10);
    smoke.fillCircle(22, 15, 9);
    smoke.fillCircle(30, 25, 8);
    smoke.generateTexture(`${prefix}-smoke`, 44, 38);
    smoke.destroy();
  }

  if (!scene.textures.exists(`${prefix}-flag`)) {
    const flag = scene.make.graphics({ x: 0, y: 0 }, false);
    flag.lineStyle(2, theme.trim, 1);
    flag.lineBetween(8, 4, 8, 42);
    flag.fillStyle(theme.roof, 1);
    flag.beginPath();
    flag.moveTo(9, 6);
    flag.lineTo(34, 12);
    flag.lineTo(9, 21);
    flag.closePath();
    flag.fillPath();
    flag.generateTexture(`${prefix}-flag`, 40, 46);
    flag.destroy();
  }
}

function softPuffTexture(scene: Phaser.Scene, key: string) {
  if (scene.textures.exists(key)) return;
  const size = 96;
  const canvas = scene.textures.createCanvas(key, size, size);
  if (!canvas) return;
  const context = canvas.getContext();
  const gradient = context.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(244, 240, 230, 0.75)');
  gradient.addColorStop(0.45, 'rgba(236, 232, 222, 0.35)');
  gradient.addColorStop(1, 'rgba(230, 226, 216, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  canvas.refresh();
}

export function generateCoreTextures(scene: Phaser.Scene) {
  // Kept for Boot/Preload compatibility. CityScene generates the active
  // civilization set after the player profile is known.
  diamondTexture(scene, 'tile-ghost-valid', 0x2ecc71, 0xffffff, 0.6);
  diamondTexture(scene, 'tile-ghost-invalid', 0xe74c3c, 0xffffff, 0.6);
  softPuffTexture(scene, SMOKE_PUFF_TEXTURE);
}

export function generateNpcTexture(scene: Phaser.Scene) {
  if (scene.textures.exists('npc-marker')) return;
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  graphics.fillStyle(0x7a1f1f, 1);
  graphics.lineStyle(2, 0xffffff, 1);
  graphics.fillCircle(24, 24, 20);
  graphics.strokeCircle(24, 24, 20);
  graphics.generateTexture('npc-marker', 48, 48);
  graphics.destroy();
}
