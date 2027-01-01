import { HttpException } from '@nestjs/common';
import { compare, getRounds } from 'bcrypt';
import { DbAuthentication, NO_ACCOUNT_HASH } from './db-authentication';
import { GetAccountByEmailRepository } from '../../protocols/db/authentication/db-get-account-by-email';
import { HashComparer } from '../../protocols/cryptography/hash-comparer';
import { TokenGenerator } from '../../protocols/cryptography/token-generator';
import { GetUserModel } from 'src/domain/models/user';

const account = {
  id: 1,
  name: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  password: 'hashed',
  role: 'STUDENT',
  profile: { id: 9, motivation: 'Quero aprender' },
  tokenVersion: 2,
} as unknown as GetUserModel;

const makeSut = () => {
  const repository: jest.Mocked<GetAccountByEmailRepository> = {
    getByEmail: jest.fn().mockResolvedValue(account),
  };
  const hashComparer: jest.Mocked<HashComparer> = {
    compare: jest.fn().mockResolvedValue(true),
  };
  const tokenGenerator: jest.Mocked<TokenGenerator> = {
    generate: jest
      .fn()
      .mockResolvedValue({ token: 'access', refreshToken: 'refresh' }),
  };
  const sut = new DbAuthentication(repository, hashComparer, tokenGenerator);
  return { sut, repository, hashComparer, tokenGenerator };
};

describe('DbAuthentication', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns tokens for a valid email and password', async () => {
    const { sut, hashComparer } = makeSut();

    const result = await sut.auth({
      email: account.email,
      password: 'secret',
    });

    expect(result).toEqual({ token: 'access', refreshToken: 'refresh' });
    expect(hashComparer.compare).toHaveBeenCalledWith('secret', 'hashed');
  });

  it('puts only the id, the role and the profile id in the tokens', async () => {
    const { sut, tokenGenerator } = makeSut();

    await sut.auth({ email: account.email, password: 'secret' });

    expect(tokenGenerator.generate.mock.calls[0][0]).toEqual({
      id: 1,
      role: 'STUDENT',
      profile: { id: 9 },
    });
  });

  it('starts a session of its own at the password version of the account', async () => {
    const { sut, tokenGenerator } = makeSut();

    await sut.auth({ email: account.email, password: 'secret' });
    await sut.auth({ email: account.email, password: 'secret' });

    const [first, second] = tokenGenerator.generate.mock.calls.map(
      ([, session]) => session,
    );
    expect(first.version).toBe(2);
    expect(first.sessionId).toEqual(expect.any(String));
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(Math.abs(first.authenticatedAt - Date.now() / 1000)).toBeLessThan(5);
  });

  it('does not put the password hash in the token payload', async () => {
    const { sut, tokenGenerator } = makeSut();

    await sut.auth({ email: account.email, password: 'secret' });

    expect(tokenGenerator.generate.mock.calls[0][0]).not.toHaveProperty(
      'password',
    );
  });

  it('rejects a wrong password', async () => {
    const { sut, hashComparer, tokenGenerator } = makeSut();
    hashComparer.compare.mockResolvedValue(false);

    await expect(
      sut.auth({ email: account.email, password: 'wrong' }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(tokenGenerator.generate).not.toHaveBeenCalled();
  });

  it('rejects an unknown email', async () => {
    const { sut, repository, hashComparer, tokenGenerator } = makeSut();
    repository.getByEmail.mockResolvedValue(null);

    await expect(
      sut.auth({ email: 'nobody@example.com', password: 'secret' }),
    ).rejects.toBeInstanceOf(HttpException);
    // Compared all the same, and refused even if the comparison passed.
    expect(hashComparer.compare).toHaveBeenCalledWith(
      'secret',
      NO_ACCOUNT_HASH,
    );
    expect(tokenGenerator.generate).not.toHaveBeenCalled();
  });

  it('compares an unknown email at the same cost as a real password', async () => {
    expect(getRounds(NO_ACCOUNT_HASH)).toBe(10);
    await expect(compare('secret', NO_ACCOUNT_HASH)).resolves.toBe(false);
  });
});
