import { IsInt, IsOptional, Min } from 'class-validator';

export class SetResourcesDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  WOOD?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  STONE?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  FOOD?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  GOLD?: number;
}
