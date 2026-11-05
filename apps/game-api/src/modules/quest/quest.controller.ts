import { Controller, Get, Post, Body, UseGuards, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QuestService } from './quest.service';
import { ClaimQuestRewardDto } from './dto/claim-quest-reward.dto';

@Controller('quests')
@UseGuards(JwtAuthGuard)
export class QuestController {
  constructor(private readonly questService: QuestService) {}

  @Get()
  async getQuests(@Req() req: any) {
    return this.questService.getQuests(req.user.playerId);
  }

  @Post('claim')
  @HttpCode(HttpStatus.OK)
  async claimQuestReward(@Req() req: any, @Body() dto: ClaimQuestRewardDto) {
    return this.questService.claimQuestReward(req.user.playerId, dto);
  }
}
