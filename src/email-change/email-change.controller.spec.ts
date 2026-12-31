import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';

import {
  EMAIL_CODE_RATE_LIMIT,
  EMAIL_CODE_TRY_RATE_LIMIT,
  RATE_LIMIT_MESSAGE,
  THROTTLERS,
} from 'src/infra/http/security/rate-limits';
import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { EmailChangeController } from './email-change.controller';
import { EmailChangeService } from './email-change.service';

const ASK = '/profile/me/email-change';
const CONFIRM = '/profile/me/email-change/confirm';
const pending = {
  email: 'ana.nova@example.com',
  sentTo: 'a***@example.com',
  expiresAt: '2027-01-02T15:15:00.000Z',
};

// The routes over HTTP, with the real guards and validation and a service
// that answers at once. Every request comes from the same address.
describe('the email change routes', () => {
  let app: INestApplication;
  const service = {
    request: jest.fn(),
    pending: jest.fn(),
    confirm: jest.fn(),
  };
  const tokenOf = (student: number, type = 'access') =>
    new JwtService().sign(
      { payload: { id: student }, type, sid: `phone-${student}` },
      { secret: 'access-secret', expiresIn: '1h' },
    );
  const as = (student: number) => ({
    ask: (body: object = { email: pending.email }) =>
      request(app.getHttpServer())
        .post(ASK)
        .set('Authorization', `Bearer ${tokenOf(student)}`)
        .send(body),
    confirm: (body: object = { code: '482913' }) =>
      request(app.getHttpServer())
        .post(CONFIRM)
        .set('Authorization', `Bearer ${tokenOf(student)}`)
        .send(body),
    pending: () =>
      request(app.getHttpServer())
        .get(ASK)
        .set('Authorization', `Bearer ${tokenOf(student)}`),
  });

  beforeAll(() => {
    process.env.JWT_SECRET_KEY = 'access-secret';
    process.env.JWT_REFRESH_SECRET_KEY = 'refresh-secret';
  });

  // A new app each time, so each test starts with nothing counted.
  beforeEach(async () => {
    service.request.mockReset().mockResolvedValue(pending);
    service.pending.mockReset().mockResolvedValue(pending);
    service.confirm.mockReset().mockResolvedValue({ email: pending.email });
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ global: true }),
        ThrottlerModule.forRoot({
          throttlers: THROTTLERS,
          errorMessage: RATE_LIMIT_MESSAGE,
        }),
      ],
      controllers: [EmailChangeController],
      providers: [
        { provide: EmailChangeService, useValue: service },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new FieldValidationPipe());
    await app.init();
  });

  afterEach(() => app.close());

  it('answers what the second step shows, and hands the token to the service', async () => {
    const res = await as(1).ask().expect(200);

    expect(res.body).toEqual(pending);
    const [userId, email, token] = service.request.mock.calls[0];
    expect([userId, email]).toEqual([1, pending.email]);
    expect(token).toMatchObject({ payload: { id: 1 }, sid: 'phone-1' });
  });

  it('answers the request that waits for its code, or null', async () => {
    expect((await as(1).pending().expect(200)).body).toEqual({ pending });
    service.pending.mockResolvedValue(null);
    expect((await as(1).pending().expect(200)).body).toEqual({ pending: null });
    expect(service.pending.mock.calls[0][1]).toMatchObject({ sid: 'phone-1' });
  });

  it('changes the email with the code, and hands over the token', async () => {
    const res = await as(1).confirm().expect(200);

    expect(res.body).toEqual({ email: pending.email });
    const [userId, code, token] = service.confirm.mock.calls[0];
    expect([userId, code]).toEqual([1, '482913']);
    expect(token).toMatchObject({ payload: { id: 1 }, sid: 'phone-1' });
  });

  it.each([
    ['post', ASK],
    ['get', ASK],
    ['post', CONFIRM],
  ] as const)('needs a login: %s %s', async (method, path) => {
    await request(app.getHttpServer())[method](path).send({}).expect(401);
    await request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${tokenOf(1, 'refresh')}`)
      .send({ email: pending.email, code: '482913' })
      .expect(401);
    expect(service.request).not.toHaveBeenCalled();
    expect(service.pending).not.toHaveBeenCalled();
    expect(service.confirm).not.toHaveBeenCalled();
  });

  describe('the new email', () => {
    it.each([
      [{ email: 'sem-arroba' }, 'Email inválido.'],
      [{ email: `${'a'.repeat(320)}@example.com` }, 'Email inválido.'],
      [{}, 'Campo obrigatório.'],
      [{ email: '' }, 'Campo obrigatório.'],
    ])('is checked as at sign-up: %j', async (body, message) => {
      const res = await as(1).ask(body).expect(400);

      expect(res.body.fields).toContainEqual({ field: 'email', message });
      expect(service.request).not.toHaveBeenCalled();
    });
  });

  describe('the code', () => {
    it.each([
      [{ code: '12345' }],
      [{ code: '1234567' }],
      [{ code: '12 456' }],
      [{ code: 'abcdef' }],
      [{ code: 482913 }],
      [{ code: ['482913'] }],
      [{}],
    ])('must be 6 digits, and anything else is not a try: %j', async (body) => {
      const res = await as(1).confirm(body).expect(400);

      expect(res.body.fields).toEqual([
        { field: 'code', message: 'O código tem 6 números.' },
      ]);
      expect(service.confirm).not.toHaveBeenCalled();
    });
  });

  describe('limits per student', () => {
    const asks = EMAIL_CODE_RATE_LIMIT.default.limit;
    const tries = EMAIL_CODE_TRY_RATE_LIMIT.default.limit;

    it('are 5 codes and 10 tries a minute', () => {
      expect([asks, tries]).toEqual([5, 10]);
    });

    it('stop the 6th code of a student in a minute, and nobody else', async () => {
      for (let i = 0; i < asks; i++) await as(1).ask().expect(200);

      const res = await as(1).ask().expect(429);

      expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
      expect(service.request).toHaveBeenCalledTimes(asks);
      await as(2).ask().expect(200);
    });

    it('stop the 11th try of a student in a minute, and nobody else', async () => {
      for (let i = 0; i < tries; i++) await as(1).confirm().expect(200);

      await as(1).confirm().expect(429);

      expect(service.confirm).toHaveBeenCalledTimes(tries);
      await as(2).confirm().expect(200);
    });

    it('count asking and trying apart', async () => {
      for (let i = 0; i < asks; i++) await as(1).ask().expect(200);

      await as(1).confirm().expect(200);
      await as(1).pending().expect(200);
    });
  });
});
