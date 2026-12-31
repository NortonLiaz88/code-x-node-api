import { JwtService } from '@nestjs/jwt';
import { TokenGeneratorAdapter } from './token-generator';
import { TokenInspectorAdapter } from './token-inspector';
import {
  REFRESH_MAX_AGE_DAYS,
  REFRESH_MAX_AGE_SECONDS,
  REFRESH_TOKEN_SECONDS,
  inSeconds,
  newSession,
} from './session';

describe('TokenGeneratorAdapter', () => {
  const jwtService = new JwtService();
  const generator = new TokenGeneratorAdapter(jwtService);
  const inspector = new TokenInspectorAdapter(jwtService);
  const session = () => newSession(0, new Date());

  beforeAll(() => {
    process.env.JWT_SECRET_KEY = 'access-secret';
    process.env.JWT_REFRESH_SECRET_KEY = 'refresh-secret';
  });

  it('signs the access and refresh tokens with different secrets and types', async () => {
    const { token, refreshToken } = await generator.generate(
      { id: 1 },
      session(),
    );

    const access = await jwtService.verifyAsync(token, {
      secret: 'access-secret',
    });
    const refresh = await jwtService.verifyAsync(refreshToken, {
      secret: 'refresh-secret',
    });

    expect(access).toMatchObject({ type: 'access', payload: { id: 1 } });
    expect(refresh).toMatchObject({ type: 'refresh', payload: { id: 1 } });
    await expect(
      jwtService.verifyAsync(refreshToken, { secret: 'access-secret' }),
    ).rejects.toThrow();
  });

  it('puts only the id, the role and the profile id in the access token', async () => {
    const account = {
      id: 1,
      role: 'STUDENT',
      email: 'ana@example.com',
      name: 'Ana',
      profile: { id: 4, motivation: 'Quero aprender' },
    } as any;

    const { token, refreshToken } = await generator.generate(
      account,
      session(),
    );

    expect(jwtService.decode(token).payload).toEqual({
      id: 1,
      role: 'STUDENT',
      profile: { id: 4 },
    });
    expect(jwtService.decode(refreshToken).payload).toEqual({ id: 1 });
  });

  it('says in the refresh token which login and password version it is from', async () => {
    const login = new Date('2027-01-01T12:00:00Z');
    const from = { version: 3, sessionId: 'abc', authenticatedAt: 1 };
    from.authenticatedAt = inSeconds(login);

    const { token, refreshToken } = await generator.generate(
      { id: 1 },
      from,
      login,
    );

    expect(jwtService.decode(refreshToken)).toMatchObject({
      ver: 3,
      sid: 'abc',
      auth: inSeconds(login),
    });
    expect(jwtService.decode(token)).toMatchObject({ ver: 3, sid: 'abc' });
  });

  it('gives a refresh token 30 days', async () => {
    expect(REFRESH_TOKEN_SECONDS).toBe(30 * 24 * 60 * 60);

    const { refreshToken } = await generator.generate({ id: 1 }, session());

    const { iat, exp } = jwtService.decode(refreshToken);
    expect(exp - iat).toBe(REFRESH_TOKEN_SECONDS);
  });

  it(`never lets a refresh token pass ${REFRESH_MAX_AGE_DAYS} days after the login`, async () => {
    const now = new Date();
    const anHourLeft = {
      version: 0,
      sessionId: 'abc',
      authenticatedAt: inSeconds(now) - REFRESH_MAX_AGE_SECONDS + 3600,
    };

    const { refreshToken } = await generator.generate(
      { id: 1 },
      anHourLeft,
      now,
    );

    const { iat, exp } = jwtService.decode(refreshToken);
    expect(exp - iat).toBeLessThanOrEqual(3600);
    expect(exp - iat).toBeGreaterThan(3590);
  });

  it('accepts a refresh token at the refresh endpoint', async () => {
    const { refreshToken } = await generator.generate({ id: 1 }, session());

    await expect(inspector.verify(refreshToken)).resolves.toBe(true);
  });

  it('rejects an access token at the refresh endpoint', async () => {
    const { token } = await generator.generate({ id: 1 }, session());

    await expect(inspector.verify(token)).resolves.toBe(false);
  });

  it('rejects garbage at the refresh endpoint without throwing', async () => {
    await expect(inspector.verify('not-a-jwt')).resolves.toBe(false);
  });
});
