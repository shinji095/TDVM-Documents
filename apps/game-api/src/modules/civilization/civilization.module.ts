import { Module } from '@nestjs/common';
import { CivilizationController } from './civilization.controller';
import { CivilizationService } from './civilization.service';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule],
  controllers: [CivilizationController],
  providers: [CivilizationService],
  exports: [CivilizationService],
})
export class CivilizationModule {}
