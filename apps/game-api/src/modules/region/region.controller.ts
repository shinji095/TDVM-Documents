import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RegionService } from './region.service';

@Controller('region')
@UseGuards(JwtAuthGuard)
export class RegionController {
  constructor(private readonly regionService: RegionService) {}

  /** Plots, mines and mobs around the player's city. Mines are built through POST /buildings. */
  @Get()
  async overview(@Req() req: any) {
    return this.regionService.overview(req.user.playerId);
  }
}
