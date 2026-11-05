import { Module } from '@nestjs/common';
import { CityController } from './city.controller';
import { CityService } from './city.service';
import { DatabaseModule } from '../../database/prisma.module';
import { BuildingModule } from '../building/building.module';

@Module({
  imports: [DatabaseModule, BuildingModule],
  controllers: [CityController],
  providers: [CityService],
  exports: [CityService],
})
export class CityModule {}
