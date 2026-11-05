import { Controller, Get, Post, Body, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ArmyService } from './army.service';
import { MarchService } from './march.service';
import { TrainUnitsDto } from './dto/train-units.dto';

@Controller('army')
@UseGuards(JwtAuthGuard)
export class ArmyController {
  constructor(
    private readonly armyService: ArmyService,
    private readonly marchService: MarchService,
  ) {}

  @Get()
  async getArmy(@Req() req) {
    await this.marchService.settleForPlayer(req.user.playerId);
    return this.armyService.getArmy(req.user.playerId);
  }

  @Post('train')
  @HttpCode(HttpStatus.CREATED)
  async trainUnits(@Req() req, @Body() dto: TrainUnitsDto) {
    await this.marchService.settleForPlayer(req.user.playerId);
    return this.armyService.trainUnits(req.user.playerId, dto);
  }

  @Get('training-queue')
  async getTrainingQueue(@Req() req) {
    return this.armyService.getTrainingQueue(req.user.playerId);
  }
}
