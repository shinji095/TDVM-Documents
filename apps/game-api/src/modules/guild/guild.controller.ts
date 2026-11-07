import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsInt, IsObject, IsString, Length, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GuildService } from './guild.service';
import { OutpostService } from './outpost.service';
import { SiegeService } from './siege.service';

export class CreateGuildDto {
  @IsString()
  @Length(3, 24)
  name: string;
}

export class AmountDto {
  @IsInt()
  @Min(1)
  amount: number;
}

export class BuildOutpostDto {
  @IsString()
  zoneCode: string;
}

export class GarrisonDto {
  @IsObject()
  units: Record<string, number>;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class GuildController {
  constructor(
    private readonly guilds: GuildService,
    private readonly outposts: OutpostService,
    private readonly sieges: SiegeService,
  ) {}

  @Get('sieges')
  siegeCities(@Req() req: any) {
    return this.sieges.list(req.user.playerId);
  }

  @Post('sieges/:code/declare')
  @HttpCode(HttpStatus.CREATED)
  declareSiege(@Req() req: any, @Param('code') code: string) {
    return this.sieges.declare(req.user.playerId, code);
  }

  @Get('guilds')
  overview(@Req() req: any) {
    return this.guilds.overview(req.user.playerId);
  }

  @Post('guilds')
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: any, @Body() dto: CreateGuildDto) {
    return this.guilds.create(req.user.playerId, dto.name);
  }

  @Post('guilds/leave')
  @HttpCode(HttpStatus.OK)
  leave(@Req() req: any) {
    return this.guilds.leave(req.user.playerId);
  }

  @Post('guilds/donate')
  @HttpCode(HttpStatus.OK)
  donate(@Req() req: any, @Body() dto: AmountDto) {
    return this.guilds.donate(req.user.playerId, dto.amount);
  }

  @Post('guilds/upgrade')
  @HttpCode(HttpStatus.OK)
  upgrade(@Req() req: any) {
    return this.guilds.upgrade(req.user.playerId);
  }

  @Post('guilds/kick/:playerId')
  @HttpCode(HttpStatus.OK)
  kick(@Req() req: any, @Param('playerId') playerId: string) {
    return this.guilds.kick(req.user.playerId, playerId);
  }

  @Post('guilds/:id/join')
  @HttpCode(HttpStatus.OK)
  join(@Req() req: any, @Param('id') id: string) {
    return this.guilds.join(req.user.playerId, id);
  }

  @Get('zones')
  zones(@Req() req: any) {
    return this.guilds.zones(req.user.playerId);
  }

  @Post('zones/:code/declare')
  @HttpCode(HttpStatus.CREATED)
  declare(@Req() req: any, @Param('code') code: string) {
    return this.guilds.declare(req.user.playerId, code);
  }

  @Post('outposts')
  @HttpCode(HttpStatus.CREATED)
  build(@Req() req: any, @Body() dto: BuildOutpostDto) {
    return this.outposts.build(req.user.playerId, dto.zoneCode);
  }

  @Post('outposts/:id/collect')
  @HttpCode(HttpStatus.OK)
  collect(@Req() req: any, @Param('id') id: string) {
    return this.outposts.collect(req.user.playerId, id);
  }

  @Post('outposts/:id/reinforce')
  @HttpCode(HttpStatus.OK)
  reinforce(@Req() req: any, @Param('id') id: string, @Body() dto: AmountDto) {
    return this.outposts.reinforce(req.user.playerId, id, dto.amount);
  }

  @Post('outposts/:id/garrison')
  @HttpCode(HttpStatus.OK)
  station(@Req() req: any, @Param('id') id: string, @Body() dto: GarrisonDto) {
    return this.outposts.station(req.user.playerId, id, dto.units);
  }

  @Post('outposts/:id/recall')
  @HttpCode(HttpStatus.OK)
  recall(@Req() req: any, @Param('id') id: string, @Body() dto: GarrisonDto) {
    return this.outposts.recall(req.user.playerId, id, dto.units);
  }
}
