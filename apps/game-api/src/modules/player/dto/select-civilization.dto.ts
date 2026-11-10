import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { GENDERS, Gender } from '../../hero/character-names';

export class SelectCivilizationDto {
  @IsUUID()
  civilizationId: string;

  /** How the main hero looks. */
  @IsOptional()
  @IsIn(GENDERS)
  gender?: Gender;
}
