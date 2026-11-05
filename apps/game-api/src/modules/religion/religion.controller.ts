import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Min, ValidateIf } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ReligionService } from './religion.service';

export class HireDto {
  @IsString()
  offerKey: string;
}

export class BuildTempleDto {
  @IsInt()
  x: number;

  @IsInt()
  y: number;

  @IsString()
  missionaryId: string;
}

export class AssignDto {
  @ValidateIf((dto) => dto.missionaryId !== null)
  @IsString()
  missionaryId: string | null;
}

export class WorshipDto {
  @IsString()
  type: string;
}

export class DefameDto {
  @IsString()
  missionaryId: string;
}

export class PointsDto {
  @IsOptional() @IsInt() @Min(0) pray?: number;
  @IsOptional() @IsInt() @Min(0) missionize?: number;
  @IsOptional() @IsInt() @Min(0) defame?: number;
  @IsOptional() @IsInt() @Min(0) pious?: number;
}

@Controller('religion')
@UseGuards(JwtAuthGuard)
export class ReligionController {
  constructor(private readonly religion: ReligionService) {}

  @Get()
  overview(@Req() req: any) {
    return this.religion.overview(req.user.playerId);
  }

  @Post('hire')
  @HttpCode(HttpStatus.CREATED)
  hire(@Req() req: any, @Body() dto: HireDto) {
    return this.religion.hire(req.user.playerId, dto.offerKey);
  }

  @Post('missionaries/:id/assign')
  @HttpCode(HttpStatus.OK)
  points(@Req() req: any, @Param('id') id: string, @Body() dto: PointsDto) {
    return this.religion.spendPoints(req.user.playerId, id, dto);
  }

  @Post('temples')
  @HttpCode(HttpStatus.CREATED)
  build(@Req() req: any, @Body() dto: BuildTempleDto) {
    return this.religion.build(req.user.playerId, dto.x, dto.y, dto.missionaryId);
  }

  @Post('temples/:id/assign')
  @HttpCode(HttpStatus.OK)
  assign(@Req() req: any, @Param('id') id: string, @Body() dto: AssignDto) {
    return this.religion.assign(req.user.playerId, id, dto.missionaryId);
  }

  @Post('temples/:id/worship')
  @HttpCode(HttpStatus.OK)
  worship(@Req() req: any, @Param('id') id: string, @Body() dto: WorshipDto) {
    return this.religion.worship(req.user.playerId, id, dto.type);
  }

  @Post('temples/:id/defame')
  @HttpCode(HttpStatus.OK)
  defame(@Req() req: any, @Param('id') id: string, @Body() dto: DefameDto) {
    return this.religion.defame(req.user.playerId, id, dto.missionaryId);
  }

  @Post('temples/:id/destroy')
  @HttpCode(HttpStatus.OK)
  destroy(@Req() req: any, @Param('id') id: string) {
    return this.religion.destroy(req.user.playerId, id);
  }

  @Post('tax/:cityId')
  @HttpCode(HttpStatus.OK)
  tax(@Req() req: any, @Param('cityId') cityId: string) {
    return this.religion.tax(req.user.playerId, cityId);
  }
}
