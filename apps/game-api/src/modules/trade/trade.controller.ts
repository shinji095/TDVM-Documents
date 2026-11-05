import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsInt, IsString, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TradeService } from './trade.service';

export class HireDto {
  @IsString()
  offerKey: string;
}

export class GoldDto {
  @IsInt()
  @Min(1)
  gold: number;
}

export class BuyDto {
  @IsString()
  good: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class TravelDto {
  @IsString()
  place: string;
}

@Controller('trade')
@UseGuards(JwtAuthGuard)
export class TradeController {
  constructor(private readonly trade: TradeService) {}

  @Get()
  overview(@Req() req: any) {
    return this.trade.overview(req.user.playerId);
  }

  @Post('hire')
  @HttpCode(HttpStatus.CREATED)
  hire(@Req() req: any, @Body() dto: HireDto) {
    return this.trade.hire(req.user.playerId, dto.offerKey);
  }

  @Post('merchants/:id/load')
  @HttpCode(HttpStatus.OK)
  load(@Req() req: any, @Param('id') id: string, @Body() dto: GoldDto) {
    return this.trade.load(req.user.playerId, id, dto.gold);
  }

  @Post('merchants/:id/unload')
  @HttpCode(HttpStatus.OK)
  unload(@Req() req: any, @Param('id') id: string, @Body() dto: GoldDto) {
    return this.trade.unload(req.user.playerId, id, dto.gold);
  }

  @Post('merchants/:id/buy')
  @HttpCode(HttpStatus.OK)
  buy(@Req() req: any, @Param('id') id: string, @Body() dto: BuyDto) {
    return this.trade.buy(req.user.playerId, id, dto.good, dto.quantity);
  }

  @Post('merchants/:id/sell')
  @HttpCode(HttpStatus.OK)
  sell(@Req() req: any, @Param('id') id: string) {
    return this.trade.sell(req.user.playerId, id);
  }

  @Post('merchants/:id/travel')
  @HttpCode(HttpStatus.OK)
  travel(@Req() req: any, @Param('id') id: string, @Body() dto: TravelDto) {
    return this.trade.travel(req.user.playerId, id, dto.place);
  }
}
