import { JwtService } from '@nestjs/jwt';
import { TokenGenerator } from '../../data/protocols/cryptography/token-generator';
import { AuthToken, TokenPayload } from 'src/domain/models/auth-token';
import {
  ACCESS_TOKEN,
  REFRESH_TOKEN,
  accessTokenSecret,
  refreshTokenSecret,
} from './token-type';
import {
  REFRESH_MAX_AGE_SECONDS,
  REFRESH_TOKEN_SECONDS,
  TokenSession,
  inSeconds,
} from './session';

export class TokenGeneratorAdapter implements TokenGenerator {
  constructor(private readonly jwtService: JwtService) {}

  async generate(
    { id, role, profile }: TokenPayload,
    session: TokenSession,
    now = new Date(),
  ): Promise<AuthToken> {
    // The access token: who it is, and which login and password version it
    // comes from.
    const token = await this.jwtService.signAsync(
      {
        payload: { id, role, profile: profile ? { id: profile.id } : null },
        type: ACCESS_TOKEN,
        ver: session.version,
        sid: session.sessionId,
      },
      {
        secret: accessTokenSecret(),
        expiresIn: '1h',
      },
    );

    // The refresh token never outlives the login's own limit.
    const left =
      session.authenticatedAt + REFRESH_MAX_AGE_SECONDS - inSeconds(now);
    const refreshToken = await this.jwtService.signAsync(
      {
        payload: { id },
        type: REFRESH_TOKEN,
        ver: session.version,
        sid: session.sessionId,
        auth: session.authenticatedAt,
      },
      {
        secret: refreshTokenSecret(),
        expiresIn: Math.max(1, Math.min(REFRESH_TOKEN_SECONDS, left)),
      },
    );

    return { token, refreshToken };
  }
}
