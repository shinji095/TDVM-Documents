#!/usr/bin/env node
/**
 * Copies docs/GAME_CONFIG.*.json into the game_config_versions table. Run after editing either
 * file: the API reads config from the database. Version 1 holds the normal config and version
 * 2 the fast-test one, matching scripts/toggle-fast-test.mjs. Which one is ACTIVE is untouched.
 * NPC camps and Region mobs are copied to their table too.
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import regionGuard from './region-config-guard.cjs';

const prisma = new PrismaClient();
try {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
    const configs = ['seed', 'fasttest'].map(variant => JSON.parse(readFileSync(new URL(`../../../docs/GAME_CONFIG.${variant}.json`, import.meta.url))));
    await regionGuard.assertRegionConfigCompatible(tx, configs);
    for (const [version, variant] of [[1, 'seed'], [2, 'fasttest']]) {
      const config = JSON.parse(readFileSync(new URL(`../../../docs/GAME_CONFIG.${variant}.json`, import.meta.url)));
      const result = await tx.gameConfigVersion.updateMany({ where: { version }, data: { config } });
      console.log(`v${version} <- GAME_CONFIG.${variant}.json (${result.count} row)`);
    }
    // Camps are read from their own table during battle; both config files define the same ones.
    const { npc_enemies: npcs, region } = JSON.parse(readFileSync(new URL('../../../docs/GAME_CONFIG.seed.json', import.meta.url)));
    const all = [...npcs.definitions, ...(region?.mobs ?? [])];
    for (const npc of all) {
      const data = { name: npc.name, level: npc.level, composition: npc.composition, rewards: npc.rewards, isActive: npc.is_active };
      await tx.nPCEnemy.upsert({ where: { code: npc.code }, update: data, create: { code: npc.code, ...data } });
    }
    console.log(`${all.length} NPC camps and Region mobs synced`);
  }, { timeout: 30000 });
} finally {
  await prisma.$disconnect();
}
