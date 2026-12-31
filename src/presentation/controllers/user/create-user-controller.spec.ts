import { fieldConflict, takenField } from 'src/main/dto/error/field-errors';
import {
  LOGIN_RATE_LIMIT,
  SIGN_UP_RATE_LIMIT,
} from 'src/infra/http/security/rate-limits';
import { CreateUserController } from './create-user-controller';

describe('CreateUserController', () => {
  // The app marks these fields and goes back to the step they are in.
  it('answers which fields are taken', async () => {
    const conflict = fieldConflict([
      takenField('email'),
      takenField('username'),
    ]);
    const sut = new CreateUserController({
      createUser: jest.fn().mockRejectedValue(conflict),
    } as any);

    const error = await sut.handle({} as any).catch((e) => e);

    expect(error.getStatus()).toBe(409);
    expect(error.getResponse().fields).toEqual([
      { field: 'email', message: 'Este email já está em uso.' },
      { field: 'username', message: 'Este nome de usuário já está em uso.' },
    ]);
  });

  it('has a limit that a class can sign up within, and a bot can not', () => {
    const limit = Reflect.getMetadata(
      'THROTTLER:LIMITdefault',
      CreateUserController.prototype.handle,
    );

    expect(limit).toBe(SIGN_UP_RATE_LIMIT.default.limit);
    // As many as the logins of one address.
    expect(limit).toBe(60);
    expect(limit).toBe(LOGIN_RATE_LIMIT.address.limit);
  });
});
