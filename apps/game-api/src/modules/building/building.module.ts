import { Module } from '@nestjs/common';
import { BuildingController } from './building.controller';
import { BuildingService } from './building.service';
import { ResourceModule } from '../resource/resource.module';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [BuildingController],
  providers: [BuildingService],
  exports: [BuildingService],
})
export class BuildingModule {}
