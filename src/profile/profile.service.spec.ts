import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProfileService } from './profile.service';
import * as bcrypt from 'bcrypt';

const makeService = (others: Record<string, string>[] = []) => {
  const user = {
    findFirst: jest.fn(async ({ where }) => {
      const [field] = Object.keys(where).filter((k) => k !== 'NOT');
      return others.some((o) => o[field] === where[field]) ? { id: 2 } : null;
    }),
    update: jest.fn(async ({ data }) => ({ id: 1, ...data })),
  };
  const service = new ProfileService({ user } as any, null);
  return { service, user };
};

const conflictBody = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(ConflictException);
    return (err as ConflictException).getResponse();
  }
  throw new Error('expected a conflict');
};

describe('ProfileService.getProfile', () => {
  const stored = {
    id: 1,
    username: 'ana',
    password: 'hash',
    diamonds: 500,
    profile: { id: 4 },
  };
  const summary = { accumulatedDiamonds: 30, studyDaysThisMonth: 2 };
  const makeSut = (account: object) => {
    const user = { findUnique: jest.fn().mockResolvedValue(account) };
    const progress = { summary: jest.fn().mockResolvedValue(summary) };
    const service = new ProfileService({ user } as any, progress as any);
    return { service, progress };
  };

  it('returns the statistics, never null, and never the password', async () => {
    const { service, progress } = makeSut(stored);

    const result = await service.getProfile(1);

    expect(result.progress).toEqual(summary);
    expect(progress.summary).toHaveBeenCalledWith(1, 4);
    expect(result).not.toHaveProperty('password');
  });

  it('never returns the session fields', async () => {
    const { service } = makeSut({
      ...stored,
      tokenVersion: 2,
      keptSessionId: 'a-session',
    });

    const result = await service.getProfile(1);

    expect(result).not.toHaveProperty('tokenVersion');
    expect(result).not.toHaveProperty('keptSessionId');
  });

  it('reports one diamond balance, not the unused column', async () => {
    const { service } = makeSut(stored);

    const result = await service.getProfile(1);

    expect(result.diamonds).toBe(30);
    expect(result.progress.accumulatedDiamonds).toBe(30);
  });
});

describe('ProfileService.updateProfile', () => {
  it('saves only the fields sent, trimmed', async () => {
    const { service, user } = makeService();

    const result = await service.updateProfile(1, {
      email: ' nova@example.com ',
    });

    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: { email: 'nova@example.com' },
      }),
    );
    expect(result).not.toHaveProperty('password');
  });

  it('names every field someone else already uses', async () => {
    const { service, user } = makeService([
      { email: 'bia@example.com' },
      { username: 'bia' },
    ]);

    const body = await conflictBody(
      service.updateProfile(1, {
        username: 'bia',
        email: 'bia@example.com',
        phoneNumber: '+5592991234567',
      }),
    );

    expect(body).toMatchObject({
      statusCode: 409,
      fields: [
        { field: 'username', message: 'Este nome de usuário já está em uso.' },
        { field: 'email', message: 'Este email já está em uso.' },
      ],
    });
    expect(user.update).not.toHaveBeenCalled();
  });

  it('names the field when the database catches the duplicate', async () => {
    const { service, user } = makeService();
    user.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.21.1',
        meta: { target: ['email'] },
      }),
    );

    const body = await conflictBody(
      service.updateProfile(1, { email: 'bia@example.com' }),
    );

    expect(body).toMatchObject({ fields: [{ field: 'email' }] });
  });
});

describe('ProfileService preferences and password', () => {
  it('saves the accessibility switches without touching the password', async () => {
    const { service, user } = makeService();

    await service.updateProfile(1, { vibration: false, chatAnimation: true });

    const { data } = user.update.mock.calls[0][0];
    expect(data).toEqual({
      userPreference: {
        upsert: {
          create: { vibration: false, chatAnimation: true },
          update: { vibration: false, chatAnimation: true },
        },
      },
    });
    expect(data).not.toHaveProperty('password');
  });

  const withPassword = async (plain: string) => {
    const hash = await bcrypt.hash(plain, 4);
    const user = {
      findUnique: jest.fn(async () => ({ password: hash })),
      update: jest.fn(async (_args: any) => ({})),
    };
    return { service: new ProfileService({ user } as any, null), user };
  };

  it('changes the password when the current one matches', async () => {
    const { service, user } = await withPassword('antiga1');

    await service.changePassword(1, {
      currentPassword: 'antiga1',
      newPassword: 'nova123',
    });

    const { data } = user.update.mock.calls[0][0];
    expect(await bcrypt.compare('nova123', data.password)).toBe(true);
  });

  it('ends the other sessions and keeps the one that asked', async () => {
    const { service, user } = await withPassword('antiga1');

    await service.changePassword(
      1,
      { currentPassword: 'antiga1', newPassword: 'nova123' },
      'this-session',
    );

    expect(user.update.mock.calls[0][0].data).toMatchObject({
      tokenVersion: { increment: 1 },
      keptSessionId: 'this-session',
    });
  });

  it('ends every session when the token names none', async () => {
    const { service, user } = await withPassword('antiga1');

    await service.changePassword(1, {
      currentPassword: 'antiga1',
      newPassword: 'nova123',
    });

    expect(user.update.mock.calls[0][0].data).toMatchObject({
      tokenVersion: { increment: 1 },
      keptSessionId: null,
    });
  });

  it('names the current password field when it is wrong', async () => {
    const { service, user } = await withPassword('antiga1');

    await expect(
      service.changePassword(1, {
        currentPassword: 'errada1',
        newPassword: 'nova123',
      }),
    ).rejects.toMatchObject({
      response: { fields: [{ field: 'currentPassword' }] },
    });
    expect(user.update).not.toHaveBeenCalled();
  });
});

describe('ProfileService.updateUserAccount', () => {
  it('ends the other sessions, since it sets the password', async () => {
    const { service, user } = makeService();

    await service.updateUserAccount(
      1,
      { username: 'ana', email: 'ana@example.com', password: 'nova123' } as any,
      'this-session',
    );

    expect(user.update.mock.calls[0][0].data).toMatchObject({
      tokenVersion: { increment: 1 },
      keptSessionId: 'this-session',
    });
  });
});
