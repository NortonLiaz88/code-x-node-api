import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  Equals,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { WAITLIST_CONSENT_VERSION } from '../waitlist-consent';

const trimmed = ({ value }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class JoinWaitlistDto {
  @ApiProperty({ example: 'ana@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Email inválido.' })
  @MaxLength(254, { message: 'Email inválido.' })
  email: string;

  @ApiPropertyOptional({ example: 'Ana' })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Use até 80 caracteres.' })
  name?: string;

  @ApiPropertyOptional({
    example: 'Um grupo de programação no Discord',
    description: 'How they heard about CodeXLogi',
  })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Use até 200 caracteres.' })
  source?: string;

  @ApiProperty({
    example: WAITLIST_CONSENT_VERSION,
    description:
      'The waitlist consent version accepted (GET /waitlist/consent). Must be the current one.',
  })
  @Equals(WAITLIST_CONSENT_VERSION, {
    message: 'Aceite o uso dos seus dados para entrar na lista.',
  })
  consentVersion: string;

  // A field people never see: bots that fill every field get a polite
  // answer and nothing is saved.
  @ApiPropertyOptional({ description: 'Leave empty' })
  @Allow()
  website?: string;
}
