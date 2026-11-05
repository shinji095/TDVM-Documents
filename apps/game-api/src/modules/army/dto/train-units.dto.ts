import { IsString, IsInt, Min, Max } from 'class-validator';

export class TrainUnitsDto {
  @IsString()
  unitCode: string;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number;
}
