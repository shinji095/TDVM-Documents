import { IsString, IsUUID } from 'class-validator';

export class SelectCivilizationDto {
  @IsUUID()
  civilizationId: string;
}
