import { Controller, Get, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CityService } from './city.service';

@Controller('city')
@UseGuards(JwtAuthGuard)
export class CityController {
  constructor(private readonly cityService: CityService) {}

  @Get()
  async getOverview(@Req() req) {
    return this.cityService.getOverview(req.user.playerId);
  }

  @Get('map')
  async getMap(@Req() req) {
    return this.cityService.getMap(req.user.playerId);
  }
}
