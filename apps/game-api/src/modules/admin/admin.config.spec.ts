import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminService } from './admin.service';

function fixture(config: any, activeConfig: any = {}) {
  const events: string[] = [];
  const tx = {
    $executeRaw: vi.fn(async (_query: TemplateStringsArray) => { events.push('lock'); }),
    regionSpot: { findMany: vi.fn(async () => { events.push('spots'); return [{ key: 'wood', x: 50, y: 60 }]; }) },
    gameConfigVersion: {
      findFirst: vi.fn(async () => { events.push('baseline'); return activeConfig === null ? null : { config: activeConfig }; }),
      findUnique: vi.fn(async () => { events.push('target'); return config === null ? null : { version: 3, config }; }),
      updateMany: vi.fn(async () => { events.push('deactivate'); }),
      update: vi.fn(async () => { events.push('activate'); }),
    },
  };
  const db = { $transaction: vi.fn(async (fn) => fn(tx)), gameConfigVersion: { findMany: vi.fn(async () => [{ version: 3, status: 'ACTIVE' }]) } };
  return { service: new AdminService(db as any, {} as any), tx, db, events };
}

describe('admin Region-safe config activation', () => {
  it.each(['camp', 'trade', 'siege'])('rejects conflicting %s before changing config status', async kind => {
    const object = { code: 'public', x: 50, y: 60 };
    const config = kind === 'camp' ? { npc_enemies: { definitions: [object] } }
      : kind === 'trade' ? { trade: { places: [object] } } : { sieges: { cities: [object] } };
    const { service, tx, db, events } = fixture(config);
    await expect(service.activateConfigVersion({ version: 3 })).rejects.toBeInstanceOf(BadRequestException);
    expect(events).toEqual(['lock', 'target', 'spots', 'baseline']);
    expect(tx.$executeRaw.mock.calls[0][0][0]).toContain('pg_advisory_xact_lock(73412089)');
    expect(tx.gameConfigVersion.updateMany).not.toHaveBeenCalled();
    expect(tx.gameConfigVersion.update).not.toHaveBeenCalled();
    expect(db.gameConfigVersion.findMany).not.toHaveBeenCalled();
  });

  it('activates compatible config only after locked compatibility check', async () => {
    const { service, tx, events } = fixture({ trade: { places: [{ x: 51, y: 60 }] } });
    await expect(service.activateConfigVersion({ version: 3 })).resolves.toEqual({ versions: [{ version: 3, status: 'ACTIVE' }] });
    expect(events).toEqual(['lock', 'target', 'spots', 'baseline', 'deactivate', 'activate']);
    expect(tx.gameConfigVersion.update).toHaveBeenCalledWith({ where: { version: 3 }, data: { status: 'ACTIVE', activatedAt: expect.any(Date) } });
  });

  it('rejects duplicate Region keys without changing active config', async () => {
    const { service, tx } = fixture({ region: { deposits: [{ id: 'same' }], mobs: [{ code: 'same' }] } });
    await expect(service.activateConfigVersion({ version: 3 })).rejects.toThrow('Duplicate Region spot key');
    expect(tx.gameConfigVersion.updateMany).not.toHaveBeenCalled();
  });

  const deposit = { id: 'wood', x: 3, y: 4, building: 'SAWMILL' };
  const active = { region: { deposits: [deposit] } };
  it.each([
    [{ ...deposit, x: 5 }],
    [{ ...deposit, y: 6 }],
    [{ ...deposit, building: 'QUARRY' }],
    [],
    [{ ...deposit, id: 'renamed' }],
  ])('rejects logical changes or removal of a reserved deposit (%j)', async proposed => {
    const { service, tx, events } = fixture({ region: { deposits: proposed ? [proposed] : [] } }, active);
    await expect(service.activateConfigVersion({ version: 3 })).rejects.toThrow('cannot be removed or change logical x/y/building');
    expect(events).toEqual(['lock', 'target', 'spots', 'baseline']);
    expect(tx.gameConfigVersion.updateMany).not.toHaveBeenCalled();
    expect(tx.gameConfigVersion.update).not.toHaveBeenCalled();
  });
  it('allows new keys and edits to unreserved deposits while preserving reserved definitions', async () => {
    const oldConfig = { region: { deposits: [deposit, { id: 'unreserved', x: 8, y: 9, building: 'FARM' }] } };
    const proposed = { region: { deposits: [
      { ...deposit, name: 'Renamed display label' },
      { id: 'unreserved', x: 10, y: 11, building: 'QUARRY' },
      { id: 'new-key', x: 12, y: 13, building: 'FARM' },
    ] } };
    const { service, tx } = fixture(proposed, oldConfig);
    await expect(service.activateConfigVersion({ version: 3 })).resolves.toHaveProperty('versions');
    expect(tx.gameConfigVersion.update).toHaveBeenCalledOnce();
  });
  it('fails closed when reserved spots have no active baseline', async () => {
    const { service, tx } = fixture(active, null);
    await expect(service.activateConfigVersion({ version: 3 })).rejects.toThrow('without an active config');
    expect(tx.gameConfigVersion.updateMany).not.toHaveBeenCalled();
  });
  it('reads target within the transaction and preserves missing-version response', async () => {
    const { service, tx, events } = fixture(null);
    await expect(service.activateConfigVersion({ version: 99 })).rejects.toBeInstanceOf(NotFoundException);
    expect(events).toEqual(['lock', 'target']);
    expect(tx.gameConfigVersion.findUnique).toHaveBeenCalledWith({ where: { version: 99 } });
    expect(tx.gameConfigVersion.updateMany).not.toHaveBeenCalled();
  });
});
