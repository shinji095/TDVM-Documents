import { describe, expect, it, vi } from 'vitest';
import { ArmyService } from './army.service';

/** A queue with less than a second left is still running: it must not be finalized early. */
describe('getTrainingQueue', () => {
  it('reports the last sub-second as 1s left instead of completing early', async () => {
    const queue = { id: 'q1', cityId: 'c1', unitCode: 'FOOT', quantity: 10, status: 'IN_PROGRESS', startedAt: new Date(), completesAt: new Date(Date.now() + 400) };
    const prisma = {
      city: { findUnique: vi.fn().mockResolvedValue({ id: 'c1' }) },
      trainingQueue: { findFirst: vi.fn().mockResolvedValue(queue) },
    };
    const service = new ArmyService(prisma as any, {} as any);
    const complete = vi.spyOn(service, 'completeTraining').mockResolvedValue({} as any);
    vi.spyOn(service as any, 'loadGameConfig').mockResolvedValue({});
    vi.spyOn(service as any, 'getUnitDefinition').mockReturnValue({ name: 'Foot' });

    const result = await service.getTrainingQueue('p1');

    expect(complete).not.toHaveBeenCalled();
    expect(result.queue?.remainingSeconds).toBe(1);
  });
});
