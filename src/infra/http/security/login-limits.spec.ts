import { HttpException, NotFoundException } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';

import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { AuthService } from 'src/main/usecases/auth/auth.service';
import { PasswordResetController } from 'src/password-reset/password-reset.controller';
import { PasswordResetService } from 'src/password-reset/password-reset.service';
import { AuthController } from 'src/presentation/controllers/auth/auth.controller';
import {
  ACCOUNT_ATTEMPTS,
  ACCOUNT_ATTEMPTS_MESSAGE,
  AccountAttempts,
} from './account-attempts';
import {
  AUTH_RATE_LIMIT,
  LOGIN_RATE_LIMIT,
  RATE_LIMIT_MESSAGE,
  THROTTLERS,
} from './rate-limits';

const LOGIN = '/auth/login';
const FORGOT = '/auth/forgot-password';
const RESET = '/auth/reset-password';
const perEmail = LOGIN_RATE_LIMIT.default.limit;
const perAddress = LOGIN_RATE_LIMIT.address.limit;

// Login and the reset link over HTTP, with the app's own counts. Every
// request comes from the same address, as from a classroom.
describe('login and reset link limits', () => {
  let app: NestExpressApplication;
  const authService = { loginWithCredentials: jest.fn() };
  const passwordReset = {
    requestReset: jest.fn(),
    resetPassword: jest.fn().mockResolvedValue('ana@example.com'),
  };
  const send = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const login = (email: unknown) => send(LOGIN, { email, password: 'abc123' });
  const student = (n: number) => `aluno${n}@example.com`;

  // A new app each time, so each test starts with nothing counted.
  beforeEach(async () => {
    authService.loginWithCredentials
      .mockReset()
      .mockResolvedValue({ token: 'a', refreshToken: 'r' });
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ global: true }),
        ThrottlerModule.forRoot({
          throttlers: THROTTLERS,
          errorMessage: RATE_LIMIT_MESSAGE,
        }),
      ],
      controllers: [AuthController, PasswordResetController],
      providers: [
        AccountAttempts,
        { provide: AuthService, useValue: authService },
        { provide: PasswordResetService, useValue: passwordReset },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    // As behind the reverse proxy: the client's address comes in a header.
    app.set('trust proxy', 1);
    app.useGlobalPipes(new FieldValidationPipe());
    await app.init();
  });

  afterEach(() => app.close());

  it('are 10 a minute for an email and 60 for the address', () => {
    expect([perEmail, perAddress]).toEqual([10, 60]);
  });

  it('let a class of 30 sign in together from one address', async () => {
    for (let n = 1; n <= 30; n++) await login(student(n)).expect(201);
  });

  it('stop the 11th try for one email, and nobody else', async () => {
    for (let i = 0; i < perEmail; i++) await login(student(1)).expect(201);

    const res = await login(student(1)).expect(429);
    expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
    await login(student(2)).expect(201);
  });

  it('count an email the same in capitals or with spaces around it', async () => {
    const spellings = [
      'Aluno1@Example.com',
      '  aluno1@example.com ',
      'ALUNO1@EXAMPLE.COM',
    ];
    for (let i = 0; i < perEmail; i++) {
      await login(spellings[i % spellings.length]);
    }

    await login(student(1)).expect(429);
  });

  it('stop the 61st try of the address, whatever the emails', async () => {
    for (let n = 1; n <= perAddress; n++) await login(student(n)).expect(201);

    const res = await login(student(perAddress + 1)).expect(429);
    expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
    expect(authService.loginWithCredentials).toHaveBeenCalledTimes(perAddress);
  });

  it('count requests with no email, or one that is not text, together', async () => {
    const strange = [undefined, null, 7, ['a@example.com'], { a: 1 }, true, ''];
    for (let i = 0; i < perEmail; i++) {
      await login(strange[i % strange.length]).expect(400);
    }

    await login(undefined).expect(429);
    await login(['b@example.com']).expect(429);
    expect(authService.loginWithCredentials).not.toHaveBeenCalled();
  });

  it('count a request with no body at all', async () => {
    for (let i = 0; i < perEmail; i++) {
      await request(app.getHttpServer()).post(LOGIN).expect(400);
    }

    await request(app.getHttpServer()).post(LOGIN).expect(429);
  });

  describe('asking for a reset link', () => {
    const forgot = (email: unknown) => send(FORGOT, { email });

    it('has the same two limits, counted apart from login', async () => {
      for (let i = 0; i < perEmail; i++) await login(student(1)).expect(201);
      for (let i = 0; i < perEmail; i++) await forgot(student(1)).expect(202);

      await forgot(student(1)).expect(429);
      await forgot(' ALUNO1@example.com').expect(429);
      await forgot(student(2)).expect(202);
    });

    it('stops the 61st request of the address', async () => {
      for (let n = 1; n <= perAddress; n++)
        await forgot(student(n)).expect(202);

      await forgot(student(perAddress + 1)).expect(429);
    });
  });

  it('count the addresses of one IPv6 network as one', async () => {
    const from = (n: number) =>
      login(student(1)).set(
        'X-Forwarded-For',
        `2001:db8:1:2::${n.toString(16)}`,
      );
    for (let n = 1; n <= perEmail; n++) await from(n).expect(201);

    await from(perEmail + 1).expect(429);
    // Another network, and an IPv4 address, have their own counts.
    await login(student(1))
      .set('X-Forwarded-For', '2001:db8:1:3::1')
      .expect(201);
    await login(student(1)).set('X-Forwarded-For', '203.0.113.9').expect(201);
  });

  it('let the others sign in while one email is tried again and again', async () => {
    const email = 'ana@example.com';
    for (let n = 1; n <= perAddress + 10; n++) await login(email);

    await login(email).expect(429);
    await login('beto@example.com').expect(201);
  });

  describe('for one email over many addresses', () => {
    const EMAIL = 'ana@example.com';
    const HOME = '198.51.100.7';
    const perAccount = ACCOUNT_ATTEMPTS.limit;
    const from = (ip: string, email = EMAIL) =>
      login(email).set('X-Forwarded-For', ip);
    const refuse = () =>
      authService.loginWithCredentials.mockRejectedValue(
        new NotFoundException('Email ou senha não conferem.'),
      );
    const accept = () =>
      authService.loginWithCredentials.mockResolvedValue({ token: 'a' });
    const useUp = async () => {
      refuse();
      for (let n = 1; n <= perAccount; n++) {
        await from(`203.0.113.${n}`).expect(404);
      }
    };

    afterEach(() => jest.restoreAllMocks());

    it('stop after 30 refused logins, without checking the password', async () => {
      await useUp();
      accept();
      authService.loginWithCredentials.mockClear();

      const res = await from('203.0.113.200').expect(429);

      expect(res.body.message).toBe(ACCOUNT_ATTEMPTS_MESSAGE);
      expect(authService.loginWithCredentials).not.toHaveBeenCalled();
      await from('203.0.113.200', 'ANA@Example.com').expect(429);
      await from('203.0.113.200', 'beto@example.com').expect(201);
    });

    it('stop tries sent together too', async () => {
      let checked = 0;
      let refuseAll: () => void;
      const wait = new Promise<void>((resolve) => (refuseAll = resolve));
      const attempts = new AccountAttempts();
      const tries = Array.from({ length: perAccount + 5 }, (_, n) =>
        attempts
          .login(EMAIL, `203.0.113.${n}`, async () => {
            checked++;
            await wait;
            throw new NotFoundException();
          })
          .catch((err: HttpException) => err.getStatus()),
      );
      refuseAll();

      const statuses = await Promise.all(tries);
      expect(checked).toBe(perAccount);
      expect(statuses.filter((status) => status === 429)).toHaveLength(5);
    });

    it('leave alone a network where the student signed in before', async () => {
      accept();
      await from(HOME).expect(201);
      await useUp();
      accept();

      await from(HOME).expect(201);
      // Known for that account only.
      await from('203.0.113.200').expect(429);
    });

    it('let in the student who resets the password', async () => {
      await useUp();
      accept();
      await from(HOME).expect(429);
      passwordReset.resetPassword.mockResolvedValueOnce(EMAIL);
      await send(RESET, { token: 'x', password: 'abc123' })
        .set('X-Forwarded-For', HOME)
        .expect(204);

      await from(HOME).expect(201);
      await from('203.0.113.200').expect(429);
    });

    it('trust no network for a reset link that is refused', async () => {
      await useUp();
      passwordReset.resetPassword.mockRejectedValueOnce(
        new NotFoundException(),
      );
      await send(RESET, { token: 'x', password: 'abc123' }).set(
        'X-Forwarded-For',
        HOME,
      );

      await from(HOME).expect(429);
    });

    it('end by themselves after 15 minutes', async () => {
      await useUp();
      accept();
      const now = Date.now();
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(now + ACCOUNT_ATTEMPTS.windowMs + 1);

      await from('203.0.113.200').expect(201);
    });

    it('count neither good logins nor failures of the server', async () => {
      accept();
      for (let n = 1; n <= perAccount; n++) await from(`192.0.2.${n}`);
      authService.loginWithCredentials.mockRejectedValue(new Error('db down'));
      for (let n = 1; n <= perAccount; n++) {
        await from(`203.0.113.${n}`).expect(500);
      }

      refuse();
      await from('203.0.113.200').expect(404);
    });
  });

  it('leave the address count out of the routes that set no limit for it', async () => {
    const withIt = await login(student(1));
    const without = await send(RESET, { token: 'x', password: 'abc123' });

    expect(withIt.headers['x-ratelimit-limit-address']).toBe(`${perAddress}`);
    expect(without.headers['x-ratelimit-limit-address']).toBeUndefined();
    expect(without.headers['x-ratelimit-limit']).toBe(
      `${AUTH_RATE_LIMIT.default.limit}`,
    );
  });
});
