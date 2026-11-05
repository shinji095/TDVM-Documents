import { Controller, Get, Post, Body, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlayerService } from './player.service';
import { SelectCivilizationDto } from './dto/select-civilization.dto';

@Controller('players')
@UseGuards(JwtAuthGuard)
export class PlayerController {
  constructor(private readonly playerService: PlayerService) {}

  @Get('me')
  async getProfile(@Req() req) {
    return this.playerService.getProfile(req.user.playerId);
  }

  @Post('civilization')
  async selectCivilization(@Req() req, @Body() dto: SelectCivilizationDto) {
    return this.playerService.selectCivilization(req.user.playerId, dto.civilizationId);
  }
}
