import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { BuildingModule } from '../building/building.module';
import { ResourceModule } from '../resource/resource.module';
import { ProgressionController } from './progression.controller';
import { ProgressionService } from './progression.service';

@Module({
  imports: [DatabaseModule, ResourceModule, BuildingModule, ArmyModule],
  controllers: [ProgressionController],
  providers: [ProgressionService],
  exports: [ProgressionService],
})
export class ProgressionModule {}
