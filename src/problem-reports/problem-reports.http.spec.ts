import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';

import {
  PROBLEM_REPORT_RATE_LIMIT,
  RATE_LIMIT_MESSAGE,
  THROTTLERS,
} from 'src/infra/http/security/rate-limits';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { RolesGuard } from 'src/main/usecases/auth/roles.guard';
import {
  AdminProblemReportsController,
  ProblemReportsController,
} from './problem-reports.controller';
import { ProblemReportsService } from './problem-reports.service';

const REPORTS = '/problem-reports';
const ADMIN = '/admin/problem-reports';
const perMinute = PROBLEM_REPORT_RATE_LIMIT.default.limit;

// The routes over HTTP, with the real guards and limits and a service that
// answers at once. Every request comes from the same address.
describe('the problem report routes', () => {
  let app: INestApplication;
  const service = { report: jest.fn(), list: jest.fn(), resolve: jest.fn() };
  const tokenOf = (id: number, role = 'STUDENT') =>
    new JwtService().sign(
      { payload: { id, role, profile: { id } }, type: 'access', ver: 1 },
      { secret: 'access-secret', expiresIn: '1h' },
    );
  const as = (id: number, role?: string) => ({
    Authorization: `Bearer ${tokenOf(id, role)}`,
  });
  const send = (student: number, body: object = valid) =>
    request(app.getHttpServer()).post(REPORTS).set(as(student)).send(body);
  const valid = { kind: 'unclear', screen: 'account' };

  beforeAll(() => {
    process.env.JWT_SECRET_KEY = 'access-secret';
    process.env.JWT_REFRESH_SECRET_KEY = 'refresh-secret';
  });

  // A new app each time, so each test starts with nothing counted.
  beforeEach(async () => {
    service.report.mockReset().mockResolvedValue({ id: 12 });
    service.list.mockReset().mockResolvedValue({ page: 1, reports: [] });
    service.resolve.mockReset().mockResolvedValue({ id: 12 });
    const prisma = {
      user: {
        findUnique: async () => ({
          tokenVersion: 1,
          keptSessionId: null,
          createdAt: new Date(0),
        }),
      },
    };
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ global: true }),
        ThrottlerModule.forRoot({
          throttlers: THROTTLERS,
          errorMessage: RATE_LIMIT_MESSAGE,
        }),
      ],
      controllers: [ProblemReportsController, AdminProblemReportsController],
      providers: [
        { provide: ProblemReportsService, useValue: service },
        { provide: PrismaClientService, useValue: prisma },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new FieldValidationPipe());
    await app.init();
  });

  afterEach(() => app.close());

  it('needs a signed-in student', async () => {
    await request(app.getHttpServer()).post(REPORTS).send(valid).expect(401);
    expect(service.report).not.toHaveBeenCalled();
  });

  it("answers 201 with the number, for the token's student", async () => {
    const res = await send(7, {
      kind: 'lesson_error',
      screen: 'lesson',
      text: '  A opção b também está certa.  ',
      lessonId: '67184d947555eb9485db5713',
      lessonVersion: 2,
    }).expect(201);

    expect(res.body).toEqual({ id: 12 });
    expect(service.report).toHaveBeenCalledWith(7, {
      kind: 'lesson_error',
      screen: 'lesson',
      text: 'A opção b também está certa.',
      lessonId: '67184d947555eb9485db5713',
      lessonVersion: 2,
    });
  });

  it('lets through the fields of the report only', async () => {
    await send(7, {
      ...valid,
      userId: 1,
      name: 'Ana',
      email: 'ana@example.com',
      screenshot: 'data:image/png;base64,AAAA',
      answer: 'print(1)',
      resolvedAt: '2027-01-01',
    }).expect(201);

    expect(service.report).toHaveBeenCalledWith(7, valid);
  });

  it('names the field of a text that is missing or too long, in Portuguese', async () => {
    const missing = await send(7, { kind: 'other', screen: 'account' });
    const long = await send(7, { ...valid, text: 'x'.repeat(1001) });

    expect(missing.status).toBe(400);
    expect(missing.body.fields).toContainEqual({
      field: 'text',
      message: 'Escreva o que aconteceu.',
    });
    expect(long.status).toBe(400);
    expect(long.body.fields).toEqual([
      { field: 'text', message: 'Use até 1000 caracteres.' },
    ]);
    expect(service.report).not.toHaveBeenCalled();
  });

  it('takes 3 a minute from a student, and counts each student apart', async () => {
    expect(perMinute).toBe(3);
    for (let i = 0; i < perMinute; i++) await send(7).expect(201);

    const refused = await send(7).expect(429);

    expect(refused.body.message).toBe(RATE_LIMIT_MESSAGE);
    expect(service.report).toHaveBeenCalledTimes(perMinute);
    // Another student of the same classroom, behind the same address.
    await send(8).expect(201);
  });

  describe('for admins', () => {
    const get = (path: string, id: number, role?: string) =>
      request(app.getHttpServer()).get(path).set(as(id, role));
    const patch = (id: number, role: string | undefined, body: object) =>
      request(app.getHttpServer())
        .patch(`${ADMIN}/12`)
        .set(as(id, role))
        .send(body);

    it('refuses a student and a request without a token', async () => {
      await get(ADMIN, 7).expect(403);
      await patch(7, undefined, { resolved: true }).expect(403);
      await request(app.getHttpServer()).get(ADMIN).expect(401);
      expect(service.list).not.toHaveBeenCalled();
      expect(service.resolve).not.toHaveBeenCalled();
    });

    it('lists a page, the first one when none is asked for', async () => {
      await get(ADMIN, 1, 'ADMIN').expect(200);
      await get(`${ADMIN}?page=3`, 1, 'ADMIN').expect(200);
      await get(`${ADMIN}?page=x`, 1, 'ADMIN').expect(400);

      expect(service.list.mock.calls).toEqual([[1], [3]]);
    });

    it('marks a report as done or open, and takes nothing else', async () => {
      await patch(1, 'ADMIN', { resolved: true }).expect(200);
      await patch(1, 'ADMIN', { resolved: false }).expect(200);
      await patch(1, 'ADMIN', {}).expect(400);
      await request(app.getHttpServer())
        .patch(`${ADMIN}/abc`)
        .set(as(1, 'ADMIN'))
        .send({ resolved: true })
        .expect(400);

      expect(service.resolve.mock.calls).toEqual([
        [12, true],
        [12, false],
      ]);
    });
  });
});
