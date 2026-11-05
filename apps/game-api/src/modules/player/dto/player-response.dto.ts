export class PlayerResponseDto {
  id: string;
  userId: string;
  username: string;
  level: number;
  exp: string;
  expRequired: number;
  civilization?: {
    id: string;
    code: string;
    name: string;
  };
  city?: {
    id: string;
    name: string;
  };
  createdAt: Date;
  updatedAt: Date;
}
