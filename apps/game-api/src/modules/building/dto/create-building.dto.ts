import { IsString, IsInt, Min, Max } from 'class-validator';

export class CreateBuildingDto {
  @IsString()
  buildingCode: string;

  @IsInt()
  @Min(0)
  @Max(9)
  gridX: number;

  @IsInt()
  @Min(0)
  @Max(9)
  gridY: number;
}
