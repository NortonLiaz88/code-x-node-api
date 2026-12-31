import { NestExpressApplication } from '@nestjs/platform-express';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  ThrottlerGuard,
  ThrottlerModule,
  ThrottlerStorage,
} from '@nestjs/throttler';
import * as request from 'supertest';

import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { AuthService } from 'src/main/usecases/auth/auth.service';
import { PasswordResetController } from 'src/password-reset/password-reset.controller';
import { PasswordResetService } from 'src/password-reset/password-reset.service';
import { AuthController } from 'src/presentation/controllers/auth/auth.controller';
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
  const passwordReset = { requestReset: jest.fn(), resetPassword: jest.fn() };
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

  it('remember nothing about the logins the address count refuses', async () => {
    for (let n = 1; n <= perAddress; n++) await login(student(n)).expect(201);
    const counts = (
      app.get(ThrottlerStorage) as unknown as { storage: Map<string, unknown> }
    ).storage;
    const before = counts.size;
    expect(before).toBeGreaterThan(perAddress);

    for (let n = 1; n <= 20; n++)
      await login(`outro${n}@example.com`).expect(429);

    expect(counts.size).toBe(before);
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
