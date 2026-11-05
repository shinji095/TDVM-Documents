import { IsInt, Min } from 'class-validator';

export class ActivateConfigDto {
  @IsInt()
  @Min(1)
  version: number;
}
