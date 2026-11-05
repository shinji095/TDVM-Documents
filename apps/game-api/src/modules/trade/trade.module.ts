import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/prisma.module';
import { ArmyModule } from '../army/army.module';
import { ResourceModule } from '../resource/resource.module';
import { TradeController } from './trade.controller';
import { TradeService } from './trade.service';

@Module({
  imports: [DatabaseModule, ArmyModule, ResourceModule],
  controllers: [TradeController],
  providers: [TradeService],
})
export class TradeModule {}
