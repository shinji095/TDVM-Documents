import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsArray, IsObject, IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MarchService } from './march.service';

export class SendMarchDto {
  @IsOptional()
  @IsString()
  regionSpotId?: string;

  @IsOptional()
  @IsString()
  npcEnemyId?: string;

  @IsOptional()
  @IsString()
  targetCityId?: string;

  @IsObject()
  units: Record<string, number>;

  @IsOptional()
  @IsString()
  zoneWarId?: string;

  @IsOptional()
  @IsString()
  outpostId?: string;

  @IsArray()
  @IsString({ each: true })
  heroIds: string[];
}

@Controller('world/marches')
@UseGuards(JwtAuthGuard)
export class MarchController {
  constructor(private readonly marchService: MarchService) {}

  @Get()
  async list(@Req() req: any) {
    return this.marchService.list(req.user.playerId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async send(@Req() req: any, @Body() dto: SendMarchDto) {
    if ([dto.zoneWarId, dto.outpostId, dto.targetCityId, dto.npcEnemyId].filter(Boolean).length !== 1 || (dto.regionSpotId && !dto.npcEnemyId)) throw new BadRequestException('Select exactly one target');
    if (dto.zoneWarId) return this.marchService.sendToWar(req.user.playerId, dto.zoneWarId, dto.units, dto.heroIds);
    if (dto.outpostId) return this.marchService.sendToOutpost(req.user.playerId, dto.outpostId, dto.units, dto.heroIds);
    if (dto.targetCityId) return this.marchService.sendPlunder(req.user.playerId, dto.targetCityId, dto.units, dto.heroIds);
    if (!dto.npcEnemyId) throw new BadRequestException('Chưa chọn mục tiêu');
    return this.marchService.send(req.user.playerId, dto.npcEnemyId, dto.units, dto.heroIds, dto.regionSpotId);
  }

  @Get('targets')
  async targets(@Req() req: any) {
    return this.marchService.targets(req.user.playerId);
  }

  @Post(':id/seen')
  @HttpCode(HttpStatus.OK)
  async seen(@Req() req: any, @Param('id') id: string) {
    return this.marchService.markSeen(req.user.playerId, id);
  }
}
