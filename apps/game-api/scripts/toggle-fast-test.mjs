#!/usr/bin/env node
/**
 * Toggle between the normal (balanced) game config and the "fast-test"
 * variant used for QA — accelerated build/train times and huge resources.
 *
 * Usage:
 *   node scripts/toggle-fast-test.mjs on    # activate fast-test config (version 2)
 *   node scripts/toggle-fast-test.mjs off   # restore baseline config (version 1)
 *   node scripts/toggle-fast-test.mjs status
 *
 * Does NOT require restarting the API server — config is read per-request
 * from the `game_config_versions` table (status = 'ACTIVE').
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const mode = process.argv[2];

async function status() {
  const versions = await prisma.gameConfigVersion.findMany({ orderBy: { version: 'asc' } });
  console.log('Game config versions:');
  for (const v of versions) {
    console.log(`  v${v.version} — ${v.status}${v.status === 'ACTIVE' ? '  <-- active now' : ''}`);
  }
}

async function activate(version) {
  await prisma.gameConfigVersion.updateMany({ data: { status: 'INACTIVE' } });
  const result = await prisma.gameConfigVersion.updateMany({
    where: { version },
    data: { status: 'ACTIVE', activatedAt: new Date() },
  });
  if (result.count === 0) {
    throw new Error(`Config version ${version} not found. Run the seed script first.`);
  }
  console.log(`Activated game config version ${version}.`);
}

try {
  if (mode === 'on') {
    await activate(2);
  } else if (mode === 'off') {
    await activate(1);
  } else if (mode === 'status') {
    await status();
  } else {
    console.log('Usage: node scripts/toggle-fast-test.mjs <on|off|status>');
    process.exit(1);
  }
} finally {
  await prisma.$disconnect();
}
