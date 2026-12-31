import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DbRefreshToken } from './db-refresh-token';
import { DbAuthentication } from './db-authentication';
import { TokenGeneratorAdapter } from 'src/infra/cryptography/token-generator';
import { TokenDecoderAdapter } from 'src/infra/cryptography/token-decoder';
import { TokenInspectorAdapter } from 'src/infra/cryptography/token-inspector';
import {
  REFRESH_MAX_AGE_DAYS,
  endOtherSessions,
} from 'src/infra/cryptography/session';

const DAY = 24 * 60 * 60 * 1000;

// The real tokens, and one account kept in memory.
const setup = () => {
  process.env.JWT_SECRET_KEY = 'access-secret';
  process.env.JWT_REFRESH_SECRET_KEY = 'refresh-secret';
  const jwt = new JwtService();
  const generator = new TokenGeneratorAdapter(jwt);
  const generate = jest.spyOn(generator, 'generate');

  const accounts = new Map<number, any>([
    [
      3,
      {
        id: 3,
        role: 'STUDENT',
        email: 'grace@example.com',
        name: 'Grace',
        password: 'hashed',
        profile: { id: 9, motivation: 'Quero aprender' },
        tokenVersion: 0,
        keptSessionId: null,
        createdAt: new Date(Date.now() - 365 * DAY),
      },
    ],
  ]);
  const repository = {
    getByEmail: async (email: string) =>
      [...accounts.values()].find((a) => a.email === email) ?? null,
    getSessionAccount: async (id: number) => {
      const a = accounts.get(id);
      return a
        ? {
            id: a.id,
            role: a.role,
            profile: { id: a.profile.id },
            tokenVersion: a.tokenVersion,
            keptSessionId: a.keptSessionId,
            createdAt: a.createdAt,
          }
        : null;
    },
  };
  // What every password change writes, as the database applies it.
  const changePassword = (keepSessionId?: string) => {
    const account = accounts.get(3);
    const { tokenVersion, keptSessionId } = endOtherSessions(keepSessionId);
    account.tokenVersion += tokenVersion.increment;
    account.keptSessionId = keptSessionId;
  };

  let now = new Date();
  const clock = { advance: (ms: number) => (now = new Date(+now + ms)) };
  const login = new DbAuthentication(
    repository,
    { compare: async () => true },
    generator,
  );
  const sut = new DbRefreshToken(
    new TokenDecoderAdapter(jwt),
    new TokenInspectorAdapter(jwt),
    generator,
    repository,
    () => now,
  );
  const signIn = () =>
    login.auth({ email: 'grace@example.com', password: 'secret' });
  // A refresh token as the API signed them before sessions had a version.
  const olderToken = () =>
    jwt.signAsync(
      {
        payload: { id: 3, email: 'grace@example.com', profile: { id: 9 } },
        type: 'refresh',
      },
      { secret: 'refresh-secret', expiresIn: '1d' },
    );
  const sessionOf = (token: string) => jwt.decode(token).sid as string;
  return {
    sut,
    jwt,
    accounts,
    changePassword,
    clock,
    signIn,
    olderToken,
    sessionOf,
    generate,
  };
};

const over = async (promise: Promise<unknown>, error: string) => {
  const refusal = await promise.then(
    () => null,
    (err) => err,
  );
  expect(refusal).toBeInstanceOf(UnauthorizedException);
  expect(refusal.getResponse()).toEqual({
    statusCode: 401,
    error,
    message: expect.stringContaining('Entre de novo'),
  });
};
// The password changed or the account is gone: the answer is the same.
const ended = (promise: Promise<unknown>) => over(promise, 'SESSION_ENDED');
const expired = (promise: Promise<unknown>) => over(promise, 'SESSION_EXPIRED');

describe('DbRefreshToken', () => {
  it('trades a refresh token for a new pair of the same login', async () => {
    const { sut, jwt, signIn } = setup();
    const first = await signIn();

    const second = await sut.refresh(first.refreshToken);

    const before = jwt.decode(first.refreshToken);
    const after = jwt.decode(second.refreshToken);
    expect(after).toMatchObject({
      type: 'refresh',
      payload: { id: 3 },
      ver: 0,
      sid: before.sid,
      auth: before.auth,
    });
    expect(jwt.decode(second.token).payload).toEqual({
      id: 3,
      role: 'STUDENT',
      profile: { id: 9 },
    });
  });

  it('rejects an access token', async () => {
    const { sut, signIn, generate } = setup();
    const { token } = await signIn();
    generate.mockClear();

    await expired(sut.refresh(token));
    expect(generate).not.toHaveBeenCalled();
  });

  describe('when the password changes', () => {
    it('ends the sessions of the other phones', async () => {
      const { sut, signIn, changePassword, sessionOf } = setup();
      const here = await signIn();
      const other = await signIn();

      changePassword(sessionOf(here.token));

      await ended(sut.refresh(other.refreshToken));
    });

    it('keeps the session that changed it', async () => {
      const { sut, jwt, signIn, changePassword, sessionOf } = setup();
      const here = await signIn();

      changePassword(sessionOf(here.token));
      const next = await sut.refresh(here.refreshToken);

      // The new pair is of the new version, and goes on working.
      expect(jwt.decode(next.refreshToken).ver).toBe(1);
      await expect(sut.refresh(next.refreshToken)).resolves.toBeTruthy();
    });

    it('ends every session after a reset by email or by an admin', async () => {
      const { sut, signIn, changePassword } = setup();
      const here = await signIn();
      const other = await signIn();

      changePassword();

      await ended(sut.refresh(here.refreshToken));
      await ended(sut.refresh(other.refreshToken));
    });

    it('ends the session kept before when it changes again elsewhere', async () => {
      const { sut, signIn, changePassword, sessionOf } = setup();
      const here = await signIn();
      const other = await signIn();

      changePassword(sessionOf(here.token));
      changePassword(sessionOf(other.token));

      await ended(sut.refresh(here.refreshToken));
      await expect(sut.refresh(other.refreshToken)).resolves.toBeTruthy();
    });

    it('lets a new login in', async () => {
      const { sut, signIn, changePassword } = setup();
      changePassword();

      const { refreshToken } = await signIn();

      await expect(sut.refresh(refreshToken)).resolves.toBeTruthy();
    });
  });

  describe('a token signed before sessions had a version', () => {
    it('keeps working until the password changes', async () => {
      const { sut, jwt, olderToken } = setup();

      const pair = await sut.refresh(await olderToken());

      expect(jwt.decode(pair.refreshToken)).toMatchObject({ ver: 0 });
      expect(jwt.decode(pair.refreshToken).sid).toEqual(expect.any(String));
    });

    it('stops working when the password changes', async () => {
      const { sut, olderToken, changePassword } = setup();
      const token = await olderToken();

      changePassword();

      await ended(sut.refresh(token));
    });

    it(`gets ${REFRESH_MAX_AGE_DAYS} days from its first refresh`, async () => {
      const { sut, jwt, olderToken, clock } = setup();

      const pair = await sut.refresh(await olderToken());
      const { auth, iat } = jwt.decode(pair.refreshToken);
      expect(Math.abs(auth - iat)).toBeLessThanOrEqual(1);

      clock.advance(REFRESH_MAX_AGE_DAYS * DAY);
      await expired(sut.refresh(pair.refreshToken));
    });
  });

  it(`asks for the password again ${REFRESH_MAX_AGE_DAYS} days after the login`, async () => {
    const { sut, jwt, signIn, clock } = setup();
    let { refreshToken } = await signIn();

    // Refreshed every day, as a student who opens the app daily.
    clock.advance(REFRESH_MAX_AGE_DAYS * DAY - 60_000);
    ({ refreshToken } = await sut.refresh(refreshToken));
    const { iat, exp } = jwt.decode(refreshToken);
    expect(exp - iat).toBeLessThanOrEqual(60);

    clock.advance(60_000);
    await expired(sut.refresh(refreshToken));
  });

  it('is 180 days', () => {
    expect(REFRESH_MAX_AGE_DAYS).toBe(180);
  });

  it('ends the session of a deleted account', async () => {
    const { sut, signIn, accounts } = setup();
    const { refreshToken } = await signIn();

    accounts.delete(3);

    await ended(sut.refresh(refreshToken));
  });

  describe('when the id belongs to an account made after the token', () => {
    // As after a restore of the database, where ids are given again.
    const remade = (accounts: Map<number, any>) =>
      (accounts.get(3).createdAt = new Date(Date.now() + 60_000));

    it('ends the session', async () => {
      const { sut, signIn, accounts } = setup();
      const { refreshToken } = await signIn();

      remade(accounts);

      await ended(sut.refresh(refreshToken));
    });

    it('ends the session of a token from before logins were dated', async () => {
      const { sut, olderToken, accounts } = setup();
      const token = await olderToken();

      remade(accounts);

      await ended(sut.refresh(token));
    });

    it('goes by the login, not by the last refresh', async () => {
      const { sut, jwt, signIn, accounts } = setup();
      const first = await signIn();
      await new Promise((resolve) => setTimeout(resolve, 2100));
      const second = await sut.refresh(first.refreshToken);
      const { auth, iat } = jwt.decode(second.refreshToken);
      expect(iat).toBeGreaterThan(auth + 1);

      // Made after the login and before that refresh.
      accounts.get(3).createdAt = new Date((auth + 1) * 1000);

      await ended(sut.refresh(second.refreshToken));
    });
  });

  it('goes on after the email changes', async () => {
    const { sut, signIn, accounts } = setup();
    const { refreshToken } = await signIn();

    accounts.get(3).email = 'hopper@example.com';

    await expect(sut.refresh(refreshToken)).resolves.toBeTruthy();
  });
});
