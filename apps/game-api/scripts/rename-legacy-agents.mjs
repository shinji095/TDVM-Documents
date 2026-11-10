#!/usr/bin/env node
/**
 * Gives merchants and missionaries hired before names were split by role a name from their own
 * list, keeping their gender. Anyone already named from that list is left alone, so it can be
 * run again safely. Names come from GAME_CONFIG.seed.json; both config files hold the same lists.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const { heroes: { names } } = JSON.parse(readFileSync(new URL('../../../docs/GAME_CONFIG.seed.json', import.meta.url)));

try {
  await prisma.$transaction(async (tx) => {
    const agents = await tx.agent.findMany({
      orderBy: { createdAt: 'asc' },
      include: { city: { include: { player: { include: { civilization: true } } } } },
    });
    const heroes = await tx.hero.findMany({ select: { cityId: true, name: true } });
    const pool = (agent) => (names[agent.city.player.civilization?.code] ?? names.ROME)[agent.kind][agent.gender];
    const usedIn = new Map();
    const used = (cityId) => usedIn.get(cityId) ?? usedIn.set(cityId, new Set()).get(cityId);
    for (const hero of heroes) used(hero.cityId).add(hero.name);

    // Names staying put are claimed first, so nobody renamed can land on one of them.
    const legacy = agents.filter((agent) => !pool(agent).includes(agent.name));
    for (const agent of agents) if (!legacy.includes(agent)) used(agent.cityId).add(agent.name);

    for (const agent of legacy) {
      const list = pool(agent);
      const start = createHash('sha256').update(agent.id).digest().readUInt32BE(0) % list.length;
      const taken = used(agent.cityId);
      let name;
      for (let round = 1; !name; round++) {
        for (let step = 0; step < list.length && !name; step++) {
          const base = list[(start + step) % list.length];
          const candidate = round === 1 ? base : `${base} ${round}`;
          if (!taken.has(candidate)) name = candidate;
        }
      }
      taken.add(name);
      await tx.agent.update({ where: { id: agent.id }, data: { name } });
      console.log(`${agent.kind} ${agent.gender}: ${agent.name} -> ${name}`);
    }
    console.log(`${legacy.length} renamed, ${agents.length - legacy.length} left as they were`);
  }, { timeout: 30000 });
} finally {
  await prisma.$disconnect();
}
