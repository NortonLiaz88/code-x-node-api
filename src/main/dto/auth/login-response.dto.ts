import { ApiProperty } from '@nestjs/swagger';

export class LoginResponseDto {
  @ApiProperty({ description: 'The access token, good for 1 hour' })
  token: string;

  @ApiProperty({
    description: 'Trades for a new pair at POST /auth/refresh-token',
  })
  refreshToken: string;
}
