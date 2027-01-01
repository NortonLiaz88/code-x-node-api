import { AccountAttempts } from 'src/infra/http/security/account-attempts';
import { AuthController } from './auth.controller';
import {
  SESSION_ENDED,
  SessionOverException,
} from 'src/main/dto/auth/session-over';

describe('AuthController.refreshToken', () => {
  it('answers a refused refresh with its code and its text for the student', async () => {
    const service = {
      refreshToken: jest
        .fn()
        .mockRejectedValue(new SessionOverException(SESSION_ENDED)),
    };
    const controller = new AuthController(
      service as any,
      new AccountAttempts(),
    );

    const refusal = await controller
      .refreshToken({ refreshToken: 'a-token' })
      .catch((err) => err);

    expect(refusal.getStatus()).toBe(401);
    expect(refusal.getResponse()).toEqual({
      statusCode: 401,
      error: 'SESSION_ENDED',
      message: 'Sua sessão foi encerrada. Entre de novo com seu email e senha.',
    });
  });

  it('answers 500 without details for anything else', async () => {
    const service = {
      refreshToken: jest.fn().mockRejectedValue(new Error('db down')),
    };
    const controller = new AuthController(
      service as any,
      new AccountAttempts(),
    );

    const refusal = await controller
      .refreshToken({ refreshToken: 'a-token' })
      .catch((err) => err);

    expect(refusal.getStatus()).toBe(500);
    expect(refusal.message).toBe('Server error');
  });
});
