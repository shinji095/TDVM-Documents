import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Min } from 'class-validator';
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

export class EncampDto {
  @IsInt()
  x: number;

  @IsInt()
  y: number;

  @IsObject()
  units: Record<string, number>;

  @IsArray()
  @IsString({ each: true })
  heroIds: string[];
}

/** A checkpoint of a battle by hand: the orders given since the last one, and how far the client has played. */
export class BattleCommandsDto {
  @IsOptional()
  @IsArray()
  commands?: unknown[];

  @IsInt()
  @Min(0)
  uptoTick: number;

  /** True to let the computer fight the rest. */
  @IsOptional()
  @IsBoolean()
  handOver?: boolean;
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

  /** Camp an army on a world tile until it is recalled. */
  @Post('encamp')
  @HttpCode(HttpStatus.CREATED)
  async encamp(@Req() req: any, @Body() dto: EncampDto) {
    return this.marchService.sendEncamp(req.user.playerId, dto.x, dto.y, dto.units, dto.heroIds);
  }

  @Post(':id/recall')
  @HttpCode(HttpStatus.OK)
  async recall(@Req() req: any, @Param('id') id: string) {
    return this.marchService.recall(req.user.playerId, id);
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

  @Get(':id/battle')
  async battle(@Req() req: any, @Param('id') id: string) {
    return this.marchService.battle(req.user.playerId, id);
  }

  @Post(':id/battle')
  @HttpCode(HttpStatus.OK)
  async openBattle(@Req() req: any, @Param('id') id: string) {
    return this.marchService.openBattle(req.user.playerId, id);
  }

  @Post(':id/battle/commands')
  @HttpCode(HttpStatus.OK)
  async battleCommands(@Req() req: any, @Param('id') id: string, @Body() dto: BattleCommandsDto) {
    return this.marchService.battleCommands(req.user.playerId, id, dto.commands, dto.uptoTick, dto.handOver ?? false);
  }

  /** The city raided takes command of its own defence: the raid is fought live, both players commanding. */
  @Post(':id/defend')
  @HttpCode(HttpStatus.OK)
  async defend(@Req() req: any, @Param('id') id: string) {
    return this.marchService.defend(req.user.playerId, id);
  }

  @Post(':id/battle/auto')
  @HttpCode(HttpStatus.OK)
  async autoBattle(@Req() req: any, @Param('id') id: string) {
    return this.marchService.autoBattle(req.user.playerId, id);
  }
}
