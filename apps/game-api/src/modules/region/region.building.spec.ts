import { describe, it, expect, vi } from 'vitest';
import { validate } from 'class-validator';
import { BuildingService } from '../building/building.service';
import { CreateBuildingDto } from '../building/dto/create-building.dto';

const spot = { id: 'spot', cityId: 'owner', key: 'wood', x: 310, y: 150 };
const config = { region: { deposits: [{ id: 'wood', building: 'SAWMILL', x: 3, y: 4 }] } };
function fixture() {
  const tx = { regionSpot: { findFirst: vi.fn(async ({ where }) => where.cityId === spot.cityId && where.id === spot.id ? spot : null) } };
  const service = new BuildingService({} as any, {} as any);
  vi.spyOn(service as any, 'getBuildingDefinition').mockImplementation(code => ({ area: code === 'SAWMILL' ? 'REGION' : 'CITY' }));
  const resolve = (owner: string, dto: any) => (service as any).resolveBuildPlacement(tx, owner, dto, config);
  return { resolve, tx };
}
const request = { buildingCode: 'SAWMILL', gridX: spot.x, gridY: spot.y, regionSpotId: spot.id };
describe('Region world-coordinate construction contract', () => {
  it('maps an owned world deposit to canonical logical storage', async () => {
    const { resolve } = fixture();
    await expect(resolve('owner',request)).resolves.toEqual({ gridX: 3, gridY: 4 });
    expect(request.gridX).toBe(310);
  });
  it('preserves legacy logical requests without a spot lookup', async () => {
    const { resolve, tx } = fixture();
    await expect(resolve('owner',{ buildingCode: 'SAWMILL', gridX: 3, gridY: 4 })).resolves.toEqual({ gridX: 3, gridY: 4 });
    expect(tx.regionSpot.findFirst).not.toHaveBeenCalled();
  });
  it.each([
    ['foreign', request],
    ['owner', { ...request, regionSpotId: 'mob-or-unknown' }],
    ['owner', { ...request, buildingCode: 'FARM' }],
    ['owner', { ...request, buildingCode: 'BARRACKS' }],
    ['owner', { ...request, gridX: 3, gridY: 4 }],
    ['owner', { ...request, gridY: 151 }],
  ])('rejects spoofed owner, spot, code or coordinates (%s)', async (owner, dto) => {
    await expect(fixture().resolve(owner,dto)).rejects.toThrow('Region deposit not found or mismatched');
  });
  it('accepts world bounds and rejects out-of-map inputs', async () => {
    expect(await validate(Object.assign(new CreateBuildingDto(), { ...request, gridX: 399, gridY: 205 }))).toEqual([]);
    expect((await validate(Object.assign(new CreateBuildingDto(), { ...request, gridX: 400 }))).length).toBeGreaterThan(0);
    expect((await validate(Object.assign(new CreateBuildingDto(), { ...request, gridY: 206 }))).length).toBeGreaterThan(0);
  });
});
