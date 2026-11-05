#!/usr/bin/env node
/**
 * Copies docs/GAME_CONFIG.*.json into the game_config_versions table. Run after editing either
 * file: the API reads config from the database. Version 1 holds the normal config and version
 * 2 the fast-test one, matching scripts/toggle-fast-test.mjs. Which one is ACTIVE is untouched.
 * NPC camps are copied to their table too.
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
try {
  for (const [version, variant] of [[1, 'seed'], [2, 'fasttest']]) {
    const config = JSON.parse(readFileSync(new URL(`../../../docs/GAME_CONFIG.${variant}.json`, import.meta.url)));
    const result = await prisma.gameConfigVersion.updateMany({ where: { version }, data: { config } });
    console.log(`v${version} <- GAME_CONFIG.${variant}.json (${result.count} row)`);
  }
  // Camps are read from their own table during battle; both config files define the same ones.
  const { npc_enemies: npcs } = JSON.parse(readFileSync(new URL('../../../docs/GAME_CONFIG.seed.json', import.meta.url)));
  for (const npc of npcs.definitions) {
    const data = { name: npc.name, level: npc.level, composition: npc.composition, rewards: npc.rewards, isActive: npc.is_active };
    await prisma.nPCEnemy.upsert({ where: { code: npc.code }, update: data, create: { code: npc.code, ...data } });
  }
  console.log(`${npcs.definitions.length} NPC camps synced`);
} finally {
  await prisma.$disconnect();
}
