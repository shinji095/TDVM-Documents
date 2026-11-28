#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const assetsRoot = resolve(root, 'public/assets');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const failures = [];
const listed = read(resolve(assetsRoot, 'manifest.json')).assets;
const civs = ['rome', 'egypt', 'persia', 'zhongguo'];

function requireFile(relative) {
  const path = resolve(assetsRoot, relative);
  if (!path.startsWith(assetsRoot + '/') || !existsSync(path)) {
    failures.push('Missing or invalid asset: ' + relative);
    return null;
  }
  return path;
}

function webpSize(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (type === 'VP8X') return [bytes.readUIntLE(data + 4, 3) + 1, bytes.readUIntLE(data + 7, 3) + 1];
    if (type === 'VP8 ') return [bytes.readUInt16LE(data + 6) & 16383, bytes.readUInt16LE(data + 8) & 16383];
    if (type === 'VP8L') { const bits = bytes.readUInt32LE(data + 1); return [(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1]; }
    offset = data + size + (size % 2);
  }
  return null;
}

for (const file of listed) requireFile(file);
if (new Set(listed).size !== listed.length) failures.push('Duplicate entries in asset manifest');

for (const civ of civs) {
  const base = 'civilizations/' + civ + '/';
  const kit = read(resolve(assetsRoot, base, 'rendered/kit.json'));
  const sprites = [
    ...Object.values(kit.eras).flatMap(era => [...Object.values(era.buildings), era.environment].filter(Boolean)),
    ...Object.values(kit.decorations),
  ];
  for (const sprite of sprites) requireFile(base + 'rendered/' + sprite.file);
  const catalog = read(resolve(assetsRoot, base, 'units/units.json'));
  for (const unit of catalog.units) requireFile(base + 'units/' + unit.file);
}

const generated = new Map();
for (const name of ['hero', 'soldier', 'interface', 'world', 'building', 'scenery']) {
  const manifest = read(resolve(assetsRoot, name + '-art-manifest.json'));
  for (const asset of manifest.assets) {
    const file = requireFile(asset.file);
    if (!file) continue;
    const bytes = readFileSync(file);
    // The world atlas manifest records checksums only and includes JSON geometry.
    if (name !== 'world' || asset.size) {
      const size = bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? [bytes.readUInt32BE(16),bytes.readUInt32BE(20)] : webpSize(bytes);
      if (!asset.size || !size || size[0] !== asset.size[0] || size[1] !== asset.size[1]) failures.push('Wrong image dimensions: ' + asset.file);
    }
    if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) failures.push('Image checksum changed: ' + asset.file);
    if (generated.has(asset.file)) failures.push('Duplicate generated asset: ' + asset.file);
    generated.set(asset.file, asset);
  }
  console.log(name + ': ' + manifest.assets.length + ' generated assets verified.');
  for (const [file, hash] of Object.entries(manifest.invariants ?? {})) {
    const invariant = requireFile('world/' + file);
    if (invariant && createHash('sha256').update(readFileSync(invariant)).digest('hex') !== hash) failures.push('World geometry changed: ' + file);
  }
}

const units = read(resolve(root, '../../docs/GAME_CONFIG.seed.json')).army.units;
for (const civ of civs) {
  const prefix = 'civilizations/' + civ + '/units/portraits/';
  for (let index = 1; index <= 6; index++) {
    for (const suffix of ['', '-full']) if (!generated.has(prefix + 'hero-' + index + '-realistic' + suffix + '.webp')) failures.push('Incomplete hero family: ' + civ + '/' + index + suffix);
  }
  for (const unit of units.filter(unit => !unit.civilization || unit.civilization.toLowerCase() === civ)) {
    if (!generated.has(prefix + unit.art + '-realistic.webp')) failures.push('Unit portrait missing from configured catalog: ' + civ + '/' + unit.art);
  }
  for (const kind of ['merchant', 'missionary']) for (const index of [1, 2]) {
    if (!generated.has(prefix + kind + '-' + index + '-realistic.webp')) failures.push('Missing agent portrait: ' + civ + '/' + kind + index);
  }
}
requireFile('ui/hero-bronze-frame.webp');
if (listed.includes('interface-art-manifest.json')) for (const file of generated.keys()) if (!listed.includes(file)) failures.push('Generated asset absent from shipping manifest: ' + file);

if (failures.length) { failures.forEach(failure => console.error(failure)); process.exit(1); }
console.log('Asset audit passed: ' + listed.length + ' shipping entries, ' + generated.size + ' generated images, all four civilization kits.');
