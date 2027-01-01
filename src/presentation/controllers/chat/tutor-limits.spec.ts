import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';

import {
  RATE_LIMIT_MESSAGE,
  START_SESSION_RATE_LIMIT,
  THROTTLERS,
  TUTOR_RATE_LIMIT,
} from 'src/infra/http/security/rate-limits';
import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { ChatService } from 'src/service/chat/chat.service';
import {
  MAX_QUESTION_LENGTH,
  TutorLimitException,
} from 'src/service/chat/tutor-limits';
import { SendMessageStreamController } from './send-message-stream/send-message-stream.controller';
import { SendMessageController } from './send-message/send-message.controller';
import { StartSessionController } from './start-session/start-session.controller';

const SEND = '/chat/send-message';
const STREAM = '/chat/send-message/stream';
const START = '/chat/start-session';
const referenceId = '5b8f2c1e-1f3a-4c1d-9a0e-2f6c9d1e7a10';
const reply = { answer: 'Um laço.', quickReplies: [], topic: 'Laços' };

// The three tutor routes over HTTP, with the real guards and a ChatService
// that answers at once. Every request comes from the same address.
describe("the tutor's routes", () => {
  let app: INestApplication;
  const chatService = {
    startSession: jest.fn(),
    sendMessage: jest.fn(),
    streamMessage: jest.fn(),
  };
  const tokenOf = (student: number) =>
    new JwtService().sign(
      { payload: { id: student, profile: { id: student } }, type: 'access' },
      { secret: 'access-secret', expiresIn: '1h' },
    );
  const post = (path: string, student: number, message = 'Oi') =>
    request(app.getHttpServer())
      .post(path)
      .set('Authorization', `Bearer ${tokenOf(student)}`)
      .send(path === START ? {} : { referenceId, message });

  beforeAll(() => {
    process.env.JWT_SECRET_KEY = 'access-secret';
    process.env.JWT_REFRESH_SECRET_KEY = 'refresh-secret';
  });

  // A new app each time, so each test starts with nothing counted.
  beforeEach(async () => {
    chatService.startSession.mockReset().mockResolvedValue({ referenceId });
    chatService.sendMessage.mockReset().mockResolvedValue(reply);
    chatService.streamMessage.mockReset().mockImplementation(async () =>
      (async function* () {
        yield { event: 'done', data: reply };
      })(),
    );
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ global: true }),
        ThrottlerModule.forRoot({
          throttlers: THROTTLERS,
          errorMessage: RATE_LIMIT_MESSAGE,
        }),
      ],
      controllers: [
        StartSessionController,
        SendMessageController,
        SendMessageStreamController,
      ],
      providers: [
        { provide: ChatService, useValue: chatService },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new FieldValidationPipe());
    await app.init();
  });

  afterEach(() => app.close());

  describe("at the day's limit", () => {
    const body = {
      statusCode: 429,
      error: 'TUTOR_DAILY_LIMIT',
      message:
        'Você chegou ao limite de perguntas de hoje. Amanhã você pode perguntar de novo. As lições continuam abertas.',
    };

    it('answers 429 with the calm text', async () => {
      chatService.sendMessage.mockRejectedValue(new TutorLimitException('day'));

      const res = await post(SEND, 1).expect(429);

      expect(res.body).toEqual(body);
    });

    it('answers the same JSON on the streaming route, with no stream', async () => {
      chatService.streamMessage.mockRejectedValue(
        new TutorLimitException('day'),
      );

      const res = await post(STREAM, 1).expect(429);

      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.body).toEqual(body);
    });

    it.each([
      ['total', 'TUTOR_TOTAL_LIMIT', /máximo de perguntas de hoje/],
      ['at-once', 'TUTOR_AT_ONCE_LIMIT', /Espere uma resposta chegar/],
    ] as const)('says which limit it was: %s', async (refusal, error, text) => {
      chatService.sendMessage.mockRejectedValue(
        new TutorLimitException(refusal),
      );

      const res = await post(SEND, 1).expect(429);

      expect(res.body).toEqual({
        statusCode: 429,
        error,
        message: expect.stringMatching(text),
      });
    });
  });

  describe('a question that is too long', () => {
    const tooLong = 'a'.repeat(MAX_QUESTION_LENGTH + 1);
    const message =
      'Sua pergunta passou de 4000 caracteres. Envie um texto menor.';

    it.each([SEND, STREAM])(
      'is refused by %s before the tutor',
      async (path) => {
        const res = await post(path, 1, tooLong).expect(400);

        expect(res.body).toMatchObject({
          statusCode: 400,
          message: [message],
          fields: [{ field: 'message', message }],
        });
        expect(chatService.sendMessage).not.toHaveBeenCalled();
        expect(chatService.streamMessage).not.toHaveBeenCalled();
      },
    );

    it('is accepted at exactly the limit', async () => {
      await post(SEND, 1, 'a'.repeat(MAX_QUESTION_LENGTH)).expect(200);
    });
  });

  describe('the questions a minute', () => {
    const limit = TUTOR_RATE_LIMIT.default.limit;

    it('are counted for each student, not for the address they share', async () => {
      for (let i = 0; i < limit; i++) await post(SEND, 1).expect(200);

      const res = await post(SEND, 1).expect(429);
      expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
      // Another student of the same classroom.
      await post(SEND, 2).expect(200);
    });

    it('are counted together on the two routes that send one', async () => {
      for (let i = 0; i < limit / 2; i++) {
        await post(SEND, 1).expect(200);
        await post(STREAM, 1).expect(200);
      }

      await post(SEND, 1).expect(429);
      const res = await post(STREAM, 1).expect(429);
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
    });

    it('leave the other routes of the student alone', async () => {
      for (let i = 0; i < limit; i++) await post(SEND, 1).expect(200);
      await post(SEND, 1).expect(429);

      await post(START, 1).expect(200);
    });
  });

  describe('new conversations', () => {
    const limit = START_SESSION_RATE_LIMIT.default.limit;

    it('are 10 a minute for each student', async () => {
      expect(limit).toBe(10);
      for (let i = 0; i < limit; i++) await post(START, 1).expect(200);

      const res = await post(START, 1).expect(429);
      expect(res.body.message).toBe(RATE_LIMIT_MESSAGE);
      expect(chatService.startSession).toHaveBeenCalledTimes(limit);
      await post(START, 2).expect(200);
    });
  });

  it("doesn't count a token that isn't valid as the student it names", async () => {
    const forged = new JwtService().sign(
      { payload: { id: 1, profile: { id: 1 } }, type: 'access' },
      { secret: 'another-secret' },
    );
    for (let i = 0; i < TUTOR_RATE_LIMIT.default.limit; i++) {
      await request(app.getHttpServer())
        .post(SEND)
        .set('Authorization', `Bearer ${forged}`)
        .send({ referenceId, message: 'Oi' })
        .expect(401);
    }

    await post(SEND, 1).expect(200);
  });

  describe('a class behind one address', () => {
    const limit = TUTOR_RATE_LIMIT.default.limit;
    const DAY = 24 * 60 * 60;
    const now = () => Math.floor(Date.now() / 1000);
    const expiredTokenOf = (student: number, madeAt = now() - 60 * 60) =>
      new JwtService().sign(
        {
          payload: { id: student, profile: { id: student } },
          type: 'access',
          iat: madeAt,
          exp: madeAt + 59 * 60,
        },
        { secret: 'access-secret' },
      );

    it('gets a 401 for each of 40 students whose token ran out, so each app renews it', async () => {
      for (let student = 1; student <= 2 * limit; student++) {
        await request(app.getHttpServer())
          .post(SEND)
          .set('Authorization', `Bearer ${expiredTokenOf(student)}`)
          .send({ referenceId, message: 'Oi' })
          .expect(401);
      }
    });

    it('counts a token that ran out for its student', async () => {
      for (let i = 0; i < limit; i++) {
        await request(app.getHttpServer())
          .post(SEND)
          .set('Authorization', `Bearer ${expiredTokenOf(1)}`)
          .send({ referenceId, message: 'Oi' })
          .expect(401);
      }

      await post(SEND, 1).expect(429);
      await post(SEND, 2).expect(200);
    });

    it('is not held up by a very old copy of its own token', async () => {
      for (let i = 0; i < limit; i++) {
        await request(app.getHttpServer())
          .post(SEND)
          .set('Authorization', `Bearer ${expiredTokenOf(1, now() - 32 * DAY)}`)
          .send({ referenceId, message: 'Oi' })
          .expect(401);
      }

      await post(SEND, 1).expect(200);
    });

    it('is not held up by requests with no token from the same address', async () => {
      const bare = () =>
        request(app.getHttpServer())
          .post(SEND)
          .send({ referenceId, message: 'Oi' });
      for (let i = 0; i < limit; i++) await bare().expect(401);
      await bare().expect(429);

      for (let student = 1; student <= 30; student++) {
        await post(SEND, student).expect(200);
        await post(START, student).expect(200);
      }
    });
  });

  it('counts a request without a valid token by its address, and refuses it', async () => {
    await request(app.getHttpServer())
      .post(SEND)
      .set('Authorization', 'Bearer not-a-token')
      .send({ referenceId, message: 'Oi' })
      .expect(401);
  });
});
