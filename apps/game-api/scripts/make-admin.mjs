#!/usr/bin/env node
/**
 * Promote an existing user account to the ADMIN role so it can access the
 * /api/v1/admin/* endpoints and the admin dashboard.
 *
 * Usage:
 *   node scripts/make-admin.mjs <email>
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const email = process.argv[2];

if (!email) {
  console.log('Usage: node scripts/make-admin.mjs <email>');
  process.exit(1);
}

try {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No user found with email ${email}`);

  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  console.log(`User ${email} is now ADMIN. Log in again to refresh session if already logged in.`);
} finally {
  await prisma.$disconnect();
}
