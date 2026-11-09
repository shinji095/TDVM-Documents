import { IsString, IsInt, Min, Max, IsOptional } from 'class-validator';

export class CreateBuildingDto {
  @IsOptional()
  @IsString()
  regionSpotId?: string;

  @IsString()
  buildingCode: string;

  /** With regionSpotId these are world coordinates; otherwise legacy logical coordinates. */
  @IsInt()
  @Min(0)
  @Max(399)
  gridX: number;

  @IsInt()
  @Min(0)
  @Max(205)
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

export class MoveBuildingDto {
  @IsInt() @Min(-1) @Max(99)
  gridX: number;
  @IsInt() @Min(-1) @Max(99)
  gridY: number;
}
