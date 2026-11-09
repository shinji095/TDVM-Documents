import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorldService } from './world.service';

@Controller('world')
@UseGuards(JwtAuthGuard)
export class WorldController {
  constructor(private readonly worldService: WorldService) {}

  @Get('cities')
  async getCities(@Req() req: any, @Query('x0') x0: string, @Query('y0') y0: string, @Query('x1') x1: string, @Query('y1') y1: string) {
    return this.worldService.getCities(req.user.playerId, Number(x0), Number(y0), Number(x1), Number(y1));
  }

  @Get('npcs')
  async getNPCEnemies(
    @Req() req: any,
    @Query('minLevel') minLevel?: string,
    @Query('maxLevel') maxLevel?: string,
    @Query('x0') x0?: string, @Query('y0') y0?: string, @Query('x1') x1?: string, @Query('y1') y1?: string,
  ) {
    const min = minLevel ? parseInt(minLevel, 10) : undefined;
    const max = maxLevel ? parseInt(maxLevel, 10) : undefined;
    return this.worldService.getNPCEnemies(req.user.playerId, min, max, x0 === undefined ? undefined : { x0:Number(x0),y0:Number(y0),x1:Number(x1),y1:Number(y1) });
  }

  @Get('npcs/:id')
  async getNPCEnemyById(@Param('id') enemyId: string) {
    return this.worldService.getNPCEnemyById(enemyId);
  }
}
