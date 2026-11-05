import { IsObject } from 'class-validator';

export class UpdateGameConfigDto {
  @IsObject()
  config: Record<string, unknown>;
}
