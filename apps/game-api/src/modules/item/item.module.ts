import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ResourceModule } from '../resource/resource.module';
import { BuildingModule } from '../building/building.module';
import { ItemController } from './item.controller';
import { ItemService } from './item.service';

@Module({
  imports: [DatabaseModule, ResourceModule, BuildingModule],
  controllers: [ItemController],
  providers: [ItemService],
})
export class ItemModule {}
