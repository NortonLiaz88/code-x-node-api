import { UnauthorizedException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

/** The password changed, or the account no longer exists. */
export const SESSION_ENDED = 'SESSION_ENDED';
/** The login is too old, or the refresh token passed its own day. */
export const SESSION_EXPIRED = 'SESSION_EXPIRED';

export type SessionOver = typeof SESSION_ENDED | typeof SESSION_EXPIRED;

/** What the student can read before signing in again. */
export const SESSION_OVER_MESSAGES: Record<SessionOver, string> = {
  SESSION_ENDED:
    'Sua sessão foi encerrada. Entre de novo com seu email e senha.',
  SESSION_EXPIRED:
    'Faz tempo que você entrou. Entre de novo com seu email e senha.',
};

export class SessionOverDto {
  @ApiProperty({ example: 401 })
  statusCode: number;

  @ApiProperty({ enum: [SESSION_ENDED, SESSION_EXPIRED] })
  error: SessionOver;

  @ApiProperty({ example: SESSION_OVER_MESSAGES.SESSION_ENDED })
  message: string;
}

/** The 401 of a refresh: why the student has to sign in again. */
export class SessionOverException extends UnauthorizedException {
  constructor(error: SessionOver) {
    const body: SessionOverDto = {
      statusCode: 401,
      error,
      message: SESSION_OVER_MESSAGES[error],
    };
    super(body);
  }
}
