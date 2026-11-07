import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { PrerequisiteNotMetException } from '../../common/exceptions/game.exceptions';
import { BuildingService } from '../building/building.service';

const SPEEDUP_QUEUES = { construction: 'constructionQueue', research: 'researchQueue', training: 'trainingQueue' } as const;

@Injectable()
export class ItemService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
    private buildingService: BuildingService,
  ) {}

  async list(playerId: string) {
    const city = await this.city(playerId);
    const config = await this.buildingService.loadGameConfig();
    const owned = await this.prisma.playerItem.findMany({ where: { cityId: city.id, quantity: { gt: 0 } } });
    const quantities = new Map(owned.map((row) => [row.itemCode, row.quantity]));
    return {
      items: config.items.definitions
        .filter((item) => quantities.has(item.code))
        .map((item) => ({ code: item.code, name: item.name, kind: item.kind, description: item.description, seconds: item.seconds ?? null, slot: item.slot ?? null, level: item.level ?? null, quantity: quantities.get(item.code) })),
    };
  }

  /** Spending the item and getting its effect are one transaction, or neither happens. */
  async use(playerId: string, code: string, target?: string) {
    const city = await this.city(playerId);
    const config = await this.buildingService.loadGameConfig();
    const item = config.items.definitions.find((definition) => definition.code === code);
    if (!item) throw new NotFoundException('Item not found');
    await this.resourceService.updateProduction(city.id);

    return this.prisma.$transaction(async (tx) => {
      const spent = await tx.playerItem.updateMany({ where: { cityId: city.id, itemCode: code, quantity: { gt: 0 } }, data: { quantity: { decrement: 1 } } });
      if (spent.count === 0) throw new PrerequisiteNotMetException('Không còn vật phẩm này');

      if (item.kind === 'CHEST') {
        // Storage caps what a chest can give, so say what really arrived, and keep the chest if nothing would.
        const before = await tx.playerResource.findMany({ where: { cityId: city.id } });
        await this.resourceService.addResources(city.id, item.grant, 'ITEM', code, tx);
        const after = await tx.playerResource.findMany({ where: { cityId: city.id } });
        const granted = Object.fromEntries(after.map((row) => [row.resourceCode, Number(row.amount) - Number(before.find((b) => b.resourceCode === row.resourceCode).amount)]));
        if (Object.values(granted).every((amount) => amount <= 0)) throw new PrerequisiteNotMetException('Kho đã đầy, chưa mở được rương');
        return { used: code, granted };
      }

      if (item.kind === 'EQUIPMENT') throw new BadRequestException('Trang bị được mặc ở bảng Anh hùng');
      if (item.kind === 'POTION' || item.kind === 'SKILL') throw new BadRequestException('Bình thuốc và sách kỹ năng dùng ở bảng Anh hùng');

      const model = SPEEDUP_QUEUES[target as keyof typeof SPEEDUP_QUEUES];
      if (!model) throw new BadRequestException('Chọn việc cần tăng tốc');
      const queue = await (tx[model] as any).findFirst({ where: { cityId: city.id, status: 'IN_PROGRESS' } });
      if (!queue) throw new PrerequisiteNotMetException('Không có việc nào đang làm để tăng tốc');
      // Never earlier than now: the existing lazy settlement then finishes it the normal way.
      const earlier = new Date(Math.max(Date.now(), queue.completesAt.getTime() - item.seconds * 1000));
      await (tx[model] as any).update({ where: { id: queue.id }, data: { completesAt: earlier } });
      return { used: code, target, completesAt: earlier };
    });
  }

  private async city(playerId: string) {
    const city = await this.prisma.city.findUnique({ where: { playerId } });
    if (!city) throw new NotFoundException('City not found');
    return city;
  }
}
