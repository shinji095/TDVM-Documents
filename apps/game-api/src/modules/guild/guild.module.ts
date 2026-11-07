import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { ResourceModule } from '../resource/resource.module';
import { GuildController } from './guild.controller';
import { GuildService } from './guild.service';
import { OutpostService } from './outpost.service';
import { SiegeService } from './siege.service';

@Module({
  imports: [DatabaseModule, ArmyModule, ResourceModule],
  controllers: [GuildController],
  providers: [GuildService, OutpostService, SiegeService],
})
export class GuildModule {}
