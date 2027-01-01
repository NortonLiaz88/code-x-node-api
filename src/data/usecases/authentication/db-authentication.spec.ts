import * as bcrypt from 'bcrypt';
import { EncrypterAdapter } from 'src/infra/cryptography/encrypter';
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

  const refusal = {
    status: 404,
    response: 'Email ou senha não conferem.',
  };

  it('refuses a wrong password', async () => {
    const { sut, hashComparer, tokenGenerator } = makeSut();
    hashComparer.compare.mockResolvedValue(false);

    await expect(
      sut.auth({ email: account.email, password: 'wrong' }),
    ).rejects.toMatchObject(refusal);
    expect(tokenGenerator.generate).not.toHaveBeenCalled();
  });

  it('refuses an unknown email with the same answer and the same work', async () => {
    const { sut, repository, hashComparer, tokenGenerator } = makeSut();
    repository.getByEmail.mockResolvedValue(null);
    // Even if the comparison said yes, there is no account to sign in.
    hashComparer.compare.mockResolvedValue(true);

    await expect(
      sut.auth({ email: 'nobody@example.com', password: 'secret' }),
    ).rejects.toMatchObject(refusal);
    expect(hashComparer.compare).toHaveBeenCalledTimes(1);
    expect(hashComparer.compare).toHaveBeenCalledWith(
      'secret',
      NO_ACCOUNT_HASH,
    );
    expect(tokenGenerator.generate).not.toHaveBeenCalled();
  });

  it('compares with a real hash, as costly as the ones of the passwords', async () => {
    const stored = await new EncrypterAdapter(10).encrypt('a-password1');

    expect(bcrypt.getRounds(NO_ACCOUNT_HASH)).toBe(bcrypt.getRounds(stored));
    await expect(bcrypt.compare('secret', NO_ACCOUNT_HASH)).resolves.toBe(
      false,
    );
  });
});
