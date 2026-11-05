import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProgressionService } from './progression.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class ProgressionController {
  constructor(private readonly progressionService: ProgressionService) {}

  @Get('progression')
  async getState(@Req() req) {
    return this.progressionService.getState(req.user.playerId);
  }

  @Post('progression/advance')
  async advance(@Req() req) {
    return this.progressionService.advanceAge(req.user.playerId);
  }

  @Get('research')
  async getResearch(@Req() req) {
    return this.progressionService.getResearch(req.user.playerId);
  }

  @Post('research/:code')
  async startResearch(@Req() req, @Param('code') code: string) {
    return this.progressionService.startResearch(req.user.playerId, code);
  }
}
