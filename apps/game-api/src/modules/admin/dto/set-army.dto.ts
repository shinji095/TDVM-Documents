import { IsInt, IsString, Min } from 'class-validator';

export class SetArmyUnitDto {
  @IsString()
  unitCode: string;

  @IsInt()
  @Min(0)
  quantity: number;
}
