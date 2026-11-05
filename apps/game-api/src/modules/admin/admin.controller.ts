import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AdminService } from './admin.service';
import { SetResourcesDto } from './dto/set-resources.dto';
import { SetPlayerProgressDto } from './dto/set-player-progress.dto';
import { SetArmyUnitDto } from './dto/set-army.dto';
import { SetUserRoleDto } from './dto/set-user-role.dto';
import { ActivateConfigDto } from './dto/activate-config.dto';
import { UpdateGameConfigDto } from './dto/update-game-config.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('summary')
  getSummary() {
    return this.adminService.getSummary();
  }

  @Get('players')
  listPlayers(@Query('search') search?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.adminService.listPlayers(search, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 20);
  }

  @Get('players/:playerId')
  getPlayerDetail(@Param('playerId') playerId: string) {
    return this.adminService.getPlayerDetail(playerId);
  }

  @Put('players/:playerId/resources')
  setResources(@Param('playerId') playerId: string, @Body() dto: SetResourcesDto) {
    return this.adminService.setResources(playerId, dto);
  }

  @Post('players/:playerId/resources/grant')
  @HttpCode(HttpStatus.OK)
  addResources(@Param('playerId') playerId: string, @Body() dto: SetResourcesDto) {
    return this.adminService.addResources(playerId, dto);
  }

  @Put('players/:playerId/progress')
  setProgress(@Param('playerId') playerId: string, @Body() dto: SetPlayerProgressDto) {
    return this.adminService.setPlayerProgress(playerId, dto);
  }

  @Put('players/:playerId/army')
  setArmyUnit(@Param('playerId') playerId: string, @Body() dto: SetArmyUnitDto) {
    return this.adminService.setArmyUnit(playerId, dto);
  }

  @Post('players/:playerId/construction/force-complete')
  @HttpCode(HttpStatus.OK)
  forceCompleteConstruction(@Param('playerId') playerId: string) {
    return this.adminService.forceCompleteConstruction(playerId);
  }

  @Post('players/:playerId/training/force-complete')
  @HttpCode(HttpStatus.OK)
  forceCompleteTraining(@Param('playerId') playerId: string) {
    return this.adminService.forceCompleteTraining(playerId);
  }

  @Put('users/:userId/role')
  setUserRole(@Param('userId') userId: string, @Body() dto: SetUserRoleDto) {
    return this.adminService.setUserRole(userId, dto);
  }

  @Get('game-config')
  listConfigVersions() {
    return this.adminService.listConfigVersions();
  }

  @Get('game-config/:version')
  getConfigVersion(@Param('version') version: string) {
    return this.adminService.getConfigVersion(parseInt(version, 10));
  }

  @Post('game-config/activate')
  @HttpCode(HttpStatus.OK)
  activateConfigVersion(@Body() dto: ActivateConfigDto) {
    return this.adminService.activateConfigVersion(dto);
  }

  @Post('game-config')
  @HttpCode(HttpStatus.CREATED)
  createConfigVersion(@Body() dto: UpdateGameConfigDto) {
    return this.adminService.createConfigVersion(dto);
  }
}
