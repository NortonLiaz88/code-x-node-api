import { ApiProperty, OmitType } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { PASSWORD_MAX } from 'src/main/dto/auth/password-rules';
import { AddUserDto } from 'src/main/dto/user/add-user/add-user.dto';

const IsSecret = () => Matches(/^[\w-]{43}$/);

export class SocialFinishDto {
  @ApiProperty({ description: 'From `start`; it never left the app' })
  @IsSecret()
  secret: string;

  @ApiProperty({ description: 'From the codex://social-login link' })
  @IsSecret()
  code: string;
}

export class SocialLinkDto {
  @ApiProperty()
  @IsSecret()
  secret: string;

  @ApiProperty({ description: 'The password of the account that exists' })
  @IsString()
  @IsNotEmpty({ message: 'Digite a senha da conta.' })
  @MaxLength(PASSWORD_MAX)
  password: string;
}

/** Sign-up without a password: the provider opens the account. */
export class SocialRegisterDto extends OmitType(AddUserDto, [
  'password',
] as const) {
  @ApiProperty()
  @IsSecret()
  secret: string;
}
