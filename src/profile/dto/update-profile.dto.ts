import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, Matches } from 'class-validator';
import { IsUsername } from 'src/main/dto/user/username-rules';

// RF-03: the fields a student edits. Leave a field out to keep it.
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'ana.souza', minLength: 3, maxLength: 32 })
  @IsOptional()
  @IsUsername()
  username?: string;

  @ApiPropertyOptional({
    example: 'ana@example.com',
    description:
      "Only the account's own email passes; it is changed with a code " +
      '(POST /profile/me/email-change)',
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+5592991234567' })
  @IsOptional()
  @Matches(/^\+?[0-9]{8,15}$/, {
    message: 'O celular precisa ter de 8 a 15 dígitos.',
  })
  phoneNumber?: string;

  // The Account accessibility switches.
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  soundEffects?: boolean;

  @ApiPropertyOptional({ example: true, description: 'Haptic feedback' })
  @IsOptional()
  @IsBoolean()
  vibration?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Animations; off works like Reduce motion',
  })
  @IsOptional()
  @IsBoolean()
  chatAnimation?: boolean;
}
