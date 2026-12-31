import { AuthToken, TokenPayload } from 'src/domain/models/auth-token';
import { TokenSession } from 'src/infra/cryptography/session';

export interface TokenGenerator {
  generate: (
    payload: TokenPayload,
    session: TokenSession,
    now?: Date,
  ) => Promise<AuthToken | null>;
}
