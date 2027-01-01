import {
  Authentication,
  AuthenticationModel,
} from 'src/domain/usecases/authentication/authentication';
import { GetAccountByEmailRepository } from '../../protocols/db/authentication/db-get-account-by-email';
import { HashComparer } from '../../../data/protocols/cryptography/hash-comparer';
import { TokenGenerator } from '../../../data/protocols/cryptography/token-generator';
import { HttpException } from '@nestjs/common';
import { AuthToken } from 'src/domain/models/auth-token';
import { newSession } from 'src/infra/cryptography/session';

// The hash of a random text nobody knows, made with the same cost as every
// password. It is compared when no account has the email, so the answer takes
// the same work either way.
export const NO_ACCOUNT_HASH =
  '$2b$10$reVWF6nX74h.MylYcv5fMOXCjccwDt8w227pH.mqDlKiodQd9bYEu';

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
      account?.password ?? NO_ACCOUNT_HASH,
    );

    if (account && isValid) {
      const { id, profile, role } = account;
      // Only what is read from the token: no name, email or profile answers.
      return this.tokenGenerator.generate(
        { id, role, profile: profile ? { id: profile.id } : null },
        newSession(account.tokenVersion ?? 0, new Date()),
      );
    }
    throw new HttpException('User does not exist ', 404);
  }
}
