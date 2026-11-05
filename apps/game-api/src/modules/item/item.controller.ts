import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ItemService } from './item.service';

export class UseItemDto {
  @IsOptional()
  @IsString()
  target?: string;
}

@Controller('items')
@UseGuards(JwtAuthGuard)
export class ItemController {
  constructor(private readonly itemService: ItemService) {}

  @Get()
  async list(@Req() req: any) {
    return this.itemService.list(req.user.playerId);
  }

  @Post(':code/use')
  @HttpCode(HttpStatus.OK)
  async use(@Req() req: any, @Param('code') code: string, @Body() dto: UseItemDto) {
    return this.itemService.use(req.user.playerId, code, dto.target);
  }
}
