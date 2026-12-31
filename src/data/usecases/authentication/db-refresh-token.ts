import { TokenGenerator } from '../../../data/protocols/cryptography/token-generator';
import { UnauthorizedException } from '@nestjs/common';
import { AuthToken } from 'src/domain/models/auth-token';
import { RefreshToken } from 'src/domain/usecases/authentication/refresh-token';
import { TokenDecoder } from '../../../data/protocols/cryptography/token-decoder';
import { TokenInspector } from '../../../data/protocols/cryptography/token-inspector';
import { GetSessionAccountRepository } from '../../protocols/db/authentication/db-get-session-account';
import {
  REFRESH_MAX_AGE_SECONDS,
  inSeconds,
} from 'src/infra/cryptography/session';
import { randomUUID } from 'crypto';

export class DbRefreshToken implements RefreshToken {
  constructor(
    private readonly tokenDecoder: TokenDecoder,
    private readonly tokenInspector: TokenInspector,
    private readonly tokenGenerator: TokenGenerator,
    private readonly accounts: GetSessionAccountRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async refresh(refreshToken: string): Promise<AuthToken | null> {
    const validToken = await this.tokenInspector.verify(refreshToken);

    if (!validToken) {
      throw new UnauthorizedException('Assinatura Inválida');
    }

    const claims = await this.tokenDecoder.decode(refreshToken);
    const id = claims?.payload?.id;
    // The account is read again each time: one that was deleted has no
    // session any more.
    const account =
      typeof id === 'number' ? await this.accounts.getSessionAccount(id) : null;
    if (!account) {
      throw new UnauthorizedException('Sessão encerrada');
    }

    // The password changed since this token's login, in another session.
    // A token from before versions existed counts as the first version.
    const sameVersion = (claims.ver ?? 0) === account.tokenVersion;
    const keptSession = !!claims.sid && claims.sid === account.keptSessionId;
    if (!sameVersion && !keptSession) {
      throw new UnauthorizedException('Sessão encerrada');
    }

    // A token from before the limit existed starts counting now.
    const now = this.now();
    const authenticatedAt = claims.auth ?? inSeconds(now);
    if (inSeconds(now) - authenticatedAt >= REFRESH_MAX_AGE_SECONDS) {
      throw new UnauthorizedException('Sessão encerrada');
    }

    return this.tokenGenerator.generate(
      { id: account.id, role: account.role, profile: account.profile },
      {
        version: account.tokenVersion,
        sessionId: claims.sid ?? randomUUID(),
        authenticatedAt,
      },
      now,
    );
  }
}
