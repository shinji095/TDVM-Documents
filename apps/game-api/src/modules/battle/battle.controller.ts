import { Controller, Get, Param, Query, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BattleService } from './battle.service';

@Controller('battles')
@UseGuards(JwtAuthGuard)
export class BattleController {
  constructor(private readonly battleService: BattleService) {}

  @Get()
  async getBattleHistory(@Req() req: any, @Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.battleService.getBattleHistory(req.user.playerId, limitNumber);
  }

  @Get(':id')
  async getBattleDetails(@Req() req: any, @Param('id') battleId: string) {
    return this.battleService.getBattleDetails(req.user.playerId, battleId);
  }
}
