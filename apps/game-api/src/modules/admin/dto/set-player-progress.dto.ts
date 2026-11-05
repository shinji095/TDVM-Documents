import { IsInt, IsOptional, Min } from 'class-validator';

export class SetPlayerProgressDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  level?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  exp?: number;
}
