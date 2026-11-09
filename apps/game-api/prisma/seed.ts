import { Prisma, PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

async function main(prisma: Prisma.TransactionClient) {
  console.log('🌱 Starting database seed...');

  // Load game config
  const configPath = path.join(__dirname, '../../../docs/GAME_CONFIG.seed.json');
  const gameConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

  const { assertRegionConfigCompatible } = require('../scripts/region-config-guard.cjs');
  await assertRegionConfigCompatible(prisma, [gameConfig]);

  // Seed civilizations
  console.log('Seeding civilizations...');
  for (const civ of gameConfig.civilizations) {
    await prisma.civilization.upsert({
      where: { code: civ.code },
      update: {
        name: civ.name,
        isActive: true,
        configVersion: gameConfig.version,
      },
      create: {
        code: civ.code,
        name: civ.name,
        isActive: true,
        configVersion: gameConfig.version,
      },
    });
    console.log(`  ✓ ${civ.name}`);
  }

  // Seed NPCs
  console.log('Seeding NPCs...');
  // World camps and lairs, then each Region's mobs: battles read all of them from this table.
  for (const npc of [...gameConfig.npc_enemies.definitions, ...(gameConfig.region?.mobs ?? [])]) {
    await prisma.nPCEnemy.upsert({
      where: { code: npc.code },
      update: {
        name: npc.name,
        level: npc.level,
        composition: npc.composition,
        rewards: npc.rewards,
        isActive: npc.is_active,
      },
      create: {
        code: npc.code,
        name: npc.name,
        level: npc.level,
        composition: npc.composition,
        rewards: npc.rewards,
        isActive: npc.is_active,
      },
    });
    console.log(`  ✓ ${npc.name} (Level ${npc.level})`);
  }

  // Seed game config version
  console.log('Seeding game config version...');
  await prisma.gameConfigVersion.upsert({
    where: { version: gameConfig.version },
    update: {
      config: gameConfig,
      checksum: 'v1-baseline',
      status: 'ACTIVE',
      activatedAt: new Date(),
    },
    create: {
      version: gameConfig.version,
      config: gameConfig,
      checksum: 'v1-baseline',
      status: 'ACTIVE',
      activatedAt: new Date(),
    },
  });
  console.log(`  ✓ Game Config Version ${gameConfig.version}`);

  console.log('✅ Database seeded successfully');
}

prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
  await main(tx);
}, { timeout: 30000 })
  .catch((e) => {
    console.error('❌ Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
