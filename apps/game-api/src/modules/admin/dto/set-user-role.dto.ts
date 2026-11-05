import { IsIn, IsString } from 'class-validator';

export class SetUserRoleDto {
  @IsString()
  @IsIn(['PLAYER', 'ADMIN'])
  role: 'PLAYER' | 'ADMIN';
}
