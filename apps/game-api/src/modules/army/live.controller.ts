import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LiveBattleService } from './live-battle.service';

/** Wars being fought live that the player has an army in. The battle itself goes over `/live` (WebSocket). */
@Controller('world/live')
@UseGuards(JwtAuthGuard)
export class LiveController {
  constructor(private liveBattles: LiveBattleService) {}

  @Get()
  list(@Req() req: any) {
    return this.liveBattles.listFor(req.user.playerId);
  }
}
