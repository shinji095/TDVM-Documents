import { Controller, Get, Post, Body, Param, UseGuards, Req, HttpCode, HttpStatus, Delete } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BuildingService } from './building.service';
import { CreateBuildingDto, CreateDefenseDto, MoveBuildingDto } from './dto/create-building.dto';

@Controller('buildings')
@UseGuards(JwtAuthGuard)
export class BuildingController {
  constructor(private readonly buildingService: BuildingService) {}

  @Get()
  async findAll(@Req() req) {
    return this.buildingService.findAll(req.user.playerId);
  }

  @Get('construction-queue')
  async getConstructionQueue(@Req() req) {
    return this.buildingService.getConstructionQueue(req.user.playerId);
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    return this.buildingService.findOne(id, req.user.playerId);
  }

  @Post('defense')
  @HttpCode(HttpStatus.CREATED)
  async buildDefense(@Req() req, @Body() dto: CreateDefenseDto) {
    return this.buildingService.buildDefense(req.user.playerId, dto.buildingCode, dto.gridX, dto.gridY);
  }

  @Delete(':id')
  async demolish(@Req() req, @Param('id') id: string) {
    return this.buildingService.demolish(req.user.playerId, id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req, @Body() dto: CreateBuildingDto) {
    return this.buildingService.create(req.user.playerId, dto);
  }

  @Post(':id/move')
  async move(@Req() req, @Param('id') id: string, @Body() dto: MoveBuildingDto) {
    return this.buildingService.move(req.user.playerId, id, dto.gridX, dto.gridY);
  }

  @Post(':id/upgrade')
  async upgrade(@Req() req, @Param('id') id: string) {
    return this.buildingService.upgrade(id, req.user.playerId);
  }
}
