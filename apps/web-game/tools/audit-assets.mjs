#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const manifestPath = resolve(root, 'public/assets/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const failures = [];

function pngInfo(path) {
  const bytes = readFileSync(path);
  const isPng = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (!isPng) return null;
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25],
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

for (const relative of manifest.assets) {
  const path = resolve(root, 'public/assets', relative);
  if (!existsSync(path)) {
    failures.push(`missing: ${relative}`);
    continue;
  }
  const info = relative.endsWith('.png') ? pngInfo(path) : null;
  const size = statSync(path).size;
  console.log(`${relative} | ${size} bytes${info ? ` | ${info.width}x${info.height} | colorType=${info.colorType} | sha256=${info.sha256}` : ''}`);
}

for (const civ of ['rome', 'egypt', 'persia', 'zhongguo']) {
  const kitDir = resolve(root, 'public/assets/civilizations', civ, 'rendered');
  const kitPath = resolve(kitDir, 'kit.json');
  if (!existsSync(kitPath)) {
    failures.push(`missing art kit: ${civ}`);
    continue;
  }
  const kit = JSON.parse(readFileSync(kitPath, 'utf8'));
  const files = [
    ...Object.values(kit.eras).flatMap((era) => [...Object.values(era.buildings), era.environment].filter(Boolean)),
    ...Object.values(kit.decorations),
  ].map((sprite) => sprite.file);
  for (const file of files) {
    if (!existsSync(resolve(kitDir, file))) failures.push(`${civ} kit.json references missing file: ${file}`);
  }
  console.log(`\n${civ} kit: ${files.length} rendered files referenced by kit.json.`);

  const unitsPath = resolve(root, 'public/assets/civilizations', civ, 'units/units.json');
  if (!existsSync(unitsPath)) {
    failures.push(`missing unit art: ${civ}`);
    continue;
  }
  for (const unit of JSON.parse(readFileSync(unitsPath, 'utf8')).units) {
    if (!existsSync(resolve(root, 'public/assets/civilizations', civ, 'units', unit.file))) failures.push(`${civ} units.json references missing file: ${unit.file}`);
  }
}

if (failures.length) {
  console.error('\nAsset audit failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log(`\nAsset audit passed: ${manifest.assets.length} manifest entries checked.`);
