import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ResourceModule } from '../resource/resource.module';
import { BuildingModule } from '../building/building.module';
import { HeroController } from './hero.controller';
import { HeroService } from './hero.service';

@Module({
  imports: [DatabaseModule, ResourceModule, BuildingModule],
  controllers: [HeroController],
  providers: [HeroService],
  exports: [HeroService],
})
export class HeroModule {}
