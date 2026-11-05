import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ResourceModule } from '../resource/resource.module';
import { DatabaseModule } from '../../database/prisma.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
