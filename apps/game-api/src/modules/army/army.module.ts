import { Module } from '@nestjs/common';
import { ArmyController } from './army.controller';
import { ArmyService } from './army.service';
import { MarchController } from './march.controller';
import { MarchService } from './march.service';
import { WarService } from './war.service';
import { FieldBattleService } from './field-battle.service';
import { BattleModule } from '../battle/battle.module';
import { HeroModule } from '../hero/hero.module';
import { ResourceModule } from '../resource/resource.module';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule, ResourceModule, BattleModule, HeroModule],
  controllers: [ArmyController, MarchController],
  providers: [ArmyService, MarchService, WarService, FieldBattleService],
  exports: [ArmyService, MarchService, WarService],
})
export class ArmyModule {}
