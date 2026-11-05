#!/usr/bin/env node
/**
 * Instantly top up a player's resources for QA/testing purposes.
 * Bypasses the API (writes directly to DB) so it also works when a player
 * is mid-test and doesn't want to go through battle/quest rewards.
 *
 * Usage:
 *   node scripts/give-resources.mjs <email> [amount]
 *
 * Example:
 *   node scripts/give-resources.mjs player1@test.com 5000000
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const email = process.argv[2];
const amount = BigInt(process.argv[3] ?? '1000000');

if (!email) {
  console.log('Usage: node scripts/give-resources.mjs <email> [amount]');
  process.exit(1);
}

try {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No user found with email ${email}`);

  const player = await prisma.player.findUnique({ where: { userId: user.id } });
  if (!player) throw new Error('Player record not found for this user');

  const city = await prisma.city.findUnique({ where: { playerId: player.id } });
  if (!city) throw new Error('This player has not selected a civilization yet (no city).');

  const resourceCodes = ['WOOD', 'STONE', 'FOOD', 'GOLD'];
  for (const code of resourceCodes) {
    await prisma.playerResource.upsert({
      where: { cityId_resourceCode: { cityId: city.id, resourceCode: code } },
      update: { amount },
      create: { cityId: city.id, resourceCode: code, amount, productionRemainder: 0 },
    });
  }

  console.log(`Set WOOD/STONE/FOOD/GOLD to ${amount} for ${email} (city ${city.id}).`);
} finally {
  await prisma.$disconnect();
}
