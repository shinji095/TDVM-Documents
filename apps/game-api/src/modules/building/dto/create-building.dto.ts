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

/** Defences may also stand in the ring around the city's own 10x10 ground; the service checks how far. */
export class CreateDefenseDto {
  @IsString()
  buildingCode: string;

  @IsInt()
  gridX: number;

  @IsInt()
  gridY: number;
}
