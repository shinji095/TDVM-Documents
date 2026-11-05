import { Module } from '@nestjs/common';
import { BattleController } from './battle.controller';
import { BattleService } from './battle.service';
import { ResourceModule } from '../resource/resource.module';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [BattleController],
  providers: [BattleService],
  exports: [BattleService],
})
export class BattleModule {}
