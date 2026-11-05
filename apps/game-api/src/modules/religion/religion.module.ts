import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { ResourceModule } from '../resource/resource.module';
import { ReligionController } from './religion.controller';
import { ReligionService } from './religion.service';

@Module({
  imports: [DatabaseModule, ArmyModule, ResourceModule],
  controllers: [ReligionController],
  providers: [ReligionService],
})
export class ReligionModule {}
