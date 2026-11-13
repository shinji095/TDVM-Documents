import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { GENDERS, Gender } from './character-names';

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
  /** Up to six slots; two slots may hold the same kind of soldier. */
  @IsArray()
  slots: { code: string; quantity: number }[];
}

export class EquipDto {
  @IsString()
  itemCode: string;
}

export class RenameDto {
  @IsString()
  name: string;
}

export class GenderDto {
  @IsIn(GENDERS)
  gender: Gender;
}

export class LearnDto {
  @IsString()
  itemCode: string;

  /** Where a new skill goes; left out when the book raises a skill the hero knows. */
  @IsOptional() @IsInt() @Min(0) @Max(5)
  slot?: number;
}

export class BeltDto {
  @IsString()
  itemCode: string;

  @IsInt() @Min(0) @Max(5)
  slot: number;

  @IsInt() @Min(1)
  quantity: number;
}

export class DrinkDto {
  @IsOptional() @IsInt() @Min(0) @Max(5)
  slot?: number;

  @IsOptional() @IsString()
  itemCode?: string;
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
    return this.heroService.assignTroops(req.user.playerId, id, dto.slots);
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

  @Post(':id/rename')
  @HttpCode(HttpStatus.OK)
  async rename(@Req() req: any, @Param('id') id: string, @Body() dto: RenameDto) {
    return this.heroService.rename(req.user.playerId, id, dto.name);
  }

  @Post(':id/gender')
  @HttpCode(HttpStatus.OK)
  async setGender(@Req() req: any, @Param('id') id: string, @Body() dto: GenderDto) {
    return this.heroService.setMainGender(req.user.playerId, id, dto.gender);
  }

  @Post(':id/skills')
  @HttpCode(HttpStatus.OK)
  async learn(@Req() req: any, @Param('id') id: string, @Body() dto: LearnDto) {
    return this.heroService.learn(req.user.playerId, id, dto.itemCode, dto.slot);
  }

  @Post(':id/skills/:slot/forget')
  @HttpCode(HttpStatus.OK)
  async forget(@Req() req: any, @Param('id') id: string, @Param('slot') slot: string) {
    return this.heroService.forget(req.user.playerId, id, Number(slot));
  }

  @Post(':id/belt')
  @HttpCode(HttpStatus.OK)
  async loadBelt(@Req() req: any, @Param('id') id: string, @Body() dto: BeltDto) {
    return this.heroService.loadBelt(req.user.playerId, id, dto.itemCode, dto.slot, dto.quantity);
  }

  @Post(':id/belt/:slot/unload')
  @HttpCode(HttpStatus.OK)
  async unloadBelt(@Req() req: any, @Param('id') id: string, @Param('slot') slot: string) {
    return this.heroService.unloadBelt(req.user.playerId, id, Number(slot));
  }

  @Post(':id/drink')
  @HttpCode(HttpStatus.OK)
  async drink(@Req() req: any, @Param('id') id: string, @Body() dto: DrinkDto) {
    return this.heroService.drink(req.user.playerId, id, dto);
  }

  @Delete(':id')
  async dismiss(@Req() req: any, @Param('id') id: string) {
    return this.heroService.dismiss(req.user.playerId, id);
  }
}
