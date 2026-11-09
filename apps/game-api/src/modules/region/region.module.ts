import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { BuildingModule } from '../building/building.module';
import { RegionController } from './region.controller';
import { RegionService } from './region.service';

@Module({
  imports: [DatabaseModule, ArmyModule, BuildingModule],
  controllers: [RegionController],
  providers: [RegionService],
})
export class RegionModule {}
