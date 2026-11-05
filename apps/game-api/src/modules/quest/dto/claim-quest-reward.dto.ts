import { IsString } from 'class-validator';

export class ClaimQuestRewardDto {
  @IsString()
  questCode: string;
}
