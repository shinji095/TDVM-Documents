import { describe, it, expect } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { MarchService } from '../army/march.service';

// Opt-in local integration test. All changes roll back, including on failure.
describe.skipIf(process.env.RUN_REGION_DB !== '1')('Region PostgreSQL guards', () => {
  it('preserves local spots and permits the same coordinates in two private Regions', async () => {
    const prisma = new PrismaClient();
    const rollback = new Error('integration rollback');
    try {
      await expect(prisma.$transaction(async tx => {
        const cities = await tx.city.findMany({ take: 2 });
        const version = await tx.gameConfigVersion.findFirst({ where: { status: 'ACTIVE' }, orderBy: { version: 'desc' } });
        if (cities.length < 2 || !version) throw new Error('Two seeded cities/config required');
        const service = new MarchService({ regionSpot: tx.regionSpot, $transaction: (fn: any) => fn(tx) } as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
        const home = { x: 180, y: 82 }, config = version.config as any;
        const before = await service.regionTiles(cities[0].id, home, config);
        expect([...(await service.regionTiles(cities[0].id, home, config))]).toEqual([...before]);
        const other = await service.regionTiles(cities[1].id, home, config);
        for (const p of config.region.deposits) {
          expect(before.get(p.id)).toMatchObject({ x: p.x, y: p.y });
          expect(other.get(p.id)).toMatchObject({ x: p.x, y: p.y });
          expect(before.get(p.id)!.id).not.toBe(other.get(p.id)!.id);
        }
        const spot = [...before.values()][0];
        await tx.$executeRawUnsafe('SAVEPOINT placement_test');
        await expect(tx.regionSpot.create({ data: { cityId: cities[0].id, key: '__duplicate_test', x: spot.x, y: spot.y } })).rejects.toMatchObject({ code: 'P2002' });
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT placement_test');
        throw rollback;
      }, { timeout: 30000 })).rejects.toBe(rollback);
    } finally { await prisma.$disconnect(); }
  });
});
