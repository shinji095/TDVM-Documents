import { Module } from '@nestjs/common';
import { WorldController } from './world.controller';
import { WorldService } from './world.service';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { BattleModule } from '../battle/battle.module';

@Module({
  imports: [DatabaseModule, ArmyModule, BattleModule],
  controllers: [WorldController],
  providers: [WorldService],
  exports: [WorldService],
})
export class WorldModule {}
