import { Module } from '@nestjs/common';
import { PlayerController } from './player.controller';
import { PlayerService } from './player.service';
import { DatabaseModule } from '../../database/prisma.module';
import { ResourceModule } from '../resource/resource.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [PlayerController],
  providers: [PlayerService],
  exports: [PlayerService],
})
export class PlayerModule {}
