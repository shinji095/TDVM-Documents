import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsInt, IsObject, IsOptional, IsString, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { HeroService } from './hero.service';

export class AssignPointsDto {
  @IsOptional() @IsInt() @Min(0) power?: number;
  @IsOptional() @IsInt() @Min(0) command?: number;
  @IsOptional() @IsInt() @Min(0) physique?: number;
  @IsOptional() @IsInt() @Min(0) intelligence?: number;
}

export class RecruitDto {
  @IsString()
  offerKey: string;
}

export class TroopsDto {
  @IsObject()
  troops: Record<string, number>;
}

export class EquipDto {
  @IsString()
  itemCode: string;
}

@Controller('heroes')
@UseGuards(JwtAuthGuard)
export class HeroController {
  constructor(private readonly heroService: HeroService) {}

  @Get()
  async list(@Req() req: any) {
    return this.heroService.overview(req.user.playerId);
  }

  @Post('recruit')
  @HttpCode(HttpStatus.CREATED)
  async recruit(@Req() req: any, @Body() dto: RecruitDto) {
    return this.heroService.recruit(req.user.playerId, dto.offerKey);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  async assign(@Req() req: any, @Param('id') id: string, @Body() dto: AssignPointsDto) {
    return this.heroService.assign(req.user.playerId, id, dto);
  }

  @Post(':id/troops')
  @HttpCode(HttpStatus.OK)
  async troops(@Req() req: any, @Param('id') id: string, @Body() dto: TroopsDto) {
    return this.heroService.assignTroops(req.user.playerId, id, dto.troops);
  }

  @Post(':id/equip')
  @HttpCode(HttpStatus.OK)
  async equip(@Req() req: any, @Param('id') id: string, @Body() dto: EquipDto) {
    return this.heroService.equip(req.user.playerId, id, dto.itemCode);
  }

  @Post(':id/unequip/:slot')
  @HttpCode(HttpStatus.OK)
  async unequip(@Req() req: any, @Param('id') id: string, @Param('slot') slot: string) {
    return this.heroService.unequip(req.user.playerId, id, slot);
  }

  @Delete(':id')
  async dismiss(@Req() req: any, @Param('id') id: string) {
    return this.heroService.dismiss(req.user.playerId, id);
  }
}
