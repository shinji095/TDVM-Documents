import { Module } from '@nestjs/common';
import { QuestController } from './quest.controller';
import { QuestService } from './quest.service';
import { ResourceModule } from '../resource/resource.module';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [QuestController],
  providers: [QuestService],
  exports: [QuestService],
})
export class QuestModule {}
