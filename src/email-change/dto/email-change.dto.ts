import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, Matches } from 'class-validator';

export class RequestEmailChangeDto {
  @ApiProperty({
    example: 'ana.nova@example.com',
    description: 'The new email, checked as at sign-up',
  })
  @IsNotEmpty()
  @IsEmail()
  email: string;
}

export class ConfirmEmailChangeDto {
  @ApiProperty({
    example: '482913',
    description: 'The 6 digits from the email sent to the current address',
  })
  @Matches(/^[0-9]{6}$/, { message: 'O código tem 6 números.' })
  code: string;
}

export class PendingEmailChangeDto {
  @ApiProperty({
    example: 'ana.nova@example.com',
    description: 'The new email that was asked for',
  })
  email: string;

  @ApiProperty({
    example: 'a***@example.com',
    description: 'The current email, masked: where the code went',
  })
  sentTo: string;

  @ApiProperty({
    example: '2027-01-02T15:15:00.000Z',
    description: 'When the code stops working',
  })
  expiresAt: Date;
}

export class PendingEmailChangeResponseDto {
  @ApiProperty({
    type: PendingEmailChangeDto,
    nullable: true,
    description: 'Null when no code is waiting to be typed',
  })
  pending: PendingEmailChangeDto | null;
}

export class EmailChangedDto {
  @ApiProperty({ example: 'ana.nova@example.com' })
  email: string;
}

export class EmailChangeProblemDto {
  @ApiProperty({ example: 503 })
  statusCode: number;

  @ApiProperty({ enum: ['EMAIL_NOT_SENT', 'EMAIL_CODE_LIMIT'] })
  error: string;

  @ApiProperty({
    example:
      'Não conseguimos enviar o email com o código. Seu email não mudou. Tente de novo mais tarde.',
    description: 'Ready to show the student',
  })
  message: string;
}
