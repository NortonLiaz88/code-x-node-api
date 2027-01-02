import {
  Authentication,
  AuthenticationModel,
} from 'src/domain/usecases/authentication/authentication';
import { GetAccountByEmailRepository } from '../../protocols/db/authentication/db-get-account-by-email';
import { HashComparer } from '../../../data/protocols/cryptography/hash-comparer';
import { TokenGenerator } from '../../../data/protocols/cryptography/token-generator';
import { HttpException } from '@nestjs/common';
import { AuthToken } from 'src/domain/models/auth-token';
import { hasPassword } from 'src/infra/cryptography/no-password';
import { newSession } from 'src/infra/cryptography/session';

/** What a refused login says, whatever was wrong: the app says the same. */
export const LOGIN_REFUSED = 'Email ou senha não conferem.';

/**
 * Compared when no account has the email, so every refused login does the
 * same work. It is the hash of a random value nobody kept, with the cost the
 * passwords have.
 */
export const NO_ACCOUNT_HASH =
  '$2b$10$sLm4keNkC0ix2Brm0NNV/eMUxHDMESYeA9S4LC6//ojr3cHUisUMK';

export class DbAuthentication implements Authentication {
  constructor(
    private readonly loadAccountByEmailRepository: GetAccountByEmailRepository,
    private readonly hashComparer: HashComparer,
    private readonly tokenGenerator: TokenGenerator,
  ) {}

  async auth(authentication: AuthenticationModel): Promise<AuthToken | null> {
    const account = await this.loadAccountByEmailRepository.getByEmail(
      authentication.email,
    );
    const isValid = await this.hashComparer.compare(
      authentication.password,
      // An account without a password takes as long to refuse as any other.
      account && hasPassword(account.password)
        ? account.password
        : NO_ACCOUNT_HASH,
    );
    if (!account || !isValid) {
      throw new HttpException(LOGIN_REFUSED, 404);
    }

    const { id, profile, role } = account;
    // Only what is read from the token: no name, email or profile answers.
    return this.tokenGenerator.generate(
      { id, role, profile: profile ? { id: profile.id } : null },
      newSession(account.tokenVersion ?? 0, new Date()),
    );
  }
}
