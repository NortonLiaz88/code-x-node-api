import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EMAIL_NEEDS_CODE, ProfileService } from './profile.service';
import * as bcrypt from 'bcrypt';

const makeService = (others: Record<string, string>[] = []) => {
  const user = {
    // The account that is being edited.
    findUnique: jest.fn(async () => ({ email: 'ana@example.com' })),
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

  it('tells a deleted account that its session is over', async () => {
    const { service, progress } = makeSut(null);

    await expect(service.getProfile(1)).rejects.toMatchObject({
      status: 401,
      response: { error: 'SESSION_ENDED' },
    });
    expect(progress.summary).not.toHaveBeenCalled();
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
      username: ' ana.souza ',
    });

    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: { username: 'ana.souza' },
      }),
    );
    expect(result).not.toHaveProperty('password');
  });

  it('names every field someone else already uses', async () => {
    const { service, user } = makeService([
      { phoneNumber: '+5592991234567' },
      { username: 'bia' },
    ]);

    const body = await conflictBody(
      service.updateProfile(1, {
        username: 'bia',
        phoneNumber: '+5592991234567',
      }),
    );

    expect(body).toMatchObject({
      statusCode: 409,
      fields: [
        { field: 'username', message: 'Este nome de usuário já está em uso.' },
        { field: 'phoneNumber', message: 'Este celular já está em uso.' },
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
        meta: { target: ['username'] },
      }),
    );

    const body = await conflictBody(
      service.updateProfile(1, { username: 'bia' }),
    );

    expect(body).toMatchObject({ fields: [{ field: 'username' }] });
  });

  // The email changes only with the code of POST /profile/me/email-change.
  describe('and the email', () => {
    it('refuses another email, next to the field, and writes nothing', async () => {
      const { service, user } = makeService();

      await expect(
        service.updateProfile(1, {
          email: 'nova@example.com',
          username: 'ana.souza',
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 400,
          fields: [{ field: 'email', message: EMAIL_NEEDS_CODE }],
        },
      });
      expect(user.update).not.toHaveBeenCalled();
    });

    it.each(['ana@example.com', ' Ana@Example.com '])(
      "lets the account's own email pass (%p) and never writes it",
      async (email) => {
        const { service, user } = makeService();

        await service.updateProfile(1, { email, username: 'ana.souza' });

        expect(user.update.mock.calls[0][0].data).toEqual({
          username: 'ana.souza',
        });
      },
    );

    it('does not say whether someone else has the email', async () => {
      const { service } = makeService([{ email: 'bia@example.com' }]);

      await expect(
        service.updateProfile(1, { email: 'bia@example.com' }),
      ).rejects.toMatchObject({ response: { statusCode: 400 } });
    });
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

  // The account as the database keeps it, with one row.
  const withPassword = async (plain: string, session: object = {}) => {
    const row = {
      password: await bcrypt.hash(plain, 4),
      tokenVersion: 0,
      keptSessionId: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      ...session,
    };
    const user = {
      findUnique: jest.fn(async () => ({ ...row })),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (where.password !== row.password) return { count: 0 };
        row.password = data.password;
        return { count: 1 };
      }),
    };
    return { service: new ProfileService({ user } as any, null), user, row };
  };
  const change = { currentPassword: 'antiga1', newPassword: 'nova123' };
  const token = (claims: object = {}) => ({
    payload: { id: 1 },
    ver: 0,
    sid: 'this-session',
    iat: 1_800_000_000,
    ...claims,
  });

  it('changes the password when the current one matches', async () => {
    const { service, row } = await withPassword('antiga1');

    await service.changePassword(1, change);

    expect(await bcrypt.compare('nova123', row.password)).toBe(true);
  });

  it('ends the other sessions and keeps the one that asked', async () => {
    const { service, user } = await withPassword('antiga1');

    await service.changePassword(1, change, token());

    expect(user.updateMany.mock.calls[0][0].data).toMatchObject({
      tokenVersion: { increment: 1 },
      keptSessionId: 'this-session',
    });
  });

  it('ends every session when the token names none', async () => {
    const { service, user } = await withPassword('antiga1');

    await service.changePassword(1, change, token({ sid: undefined }));

    expect(user.updateMany.mock.calls[0][0].data).toMatchObject({
      tokenVersion: { increment: 1 },
      keptSessionId: null,
    });
  });

  it('lets one of two changes sent together through; the other reads as a wrong password', async () => {
    const { service, row } = await withPassword('antiga1');

    const results = await Promise.allSettled([
      service.changePassword(1, change),
      service.changePassword(1, { ...change, newPassword: 'outra456' }),
    ]);

    const refused = results.filter((r) => r.status === 'rejected') as any[];
    expect(refused).toHaveLength(1);
    expect(refused[0].reason.getResponse()).toMatchObject({
      statusCode: 400,
      fields: [
        { field: 'currentPassword', message: 'A senha atual não confere.' },
      ],
    });
    const kept = (await bcrypt.compare('nova123', row.password))
      ? 'nova123'
      : 'outra456';
    expect(await bcrypt.compare(kept, row.password)).toBe(true);
  });

  describe('from a session that is over', () => {
    const over = { tokenVersion: 1 };
    const ended = {
      response: { statusCode: 401, error: 'SESSION_ENDED' },
    };

    it('refuses to change the password', async () => {
      const { service, user } = await withPassword('antiga1', over);

      await expect(
        service.changePassword(1, change, token()),
      ).rejects.toMatchObject(ended);
      expect(user.updateMany).not.toHaveBeenCalled();
    });

    it.each(['email', 'username', 'phoneNumber'])(
      'refuses to change the %s',
      async (field) => {
        const { user } = makeService();
        const findUnique = jest.fn(async () => ({
          tokenVersion: 1,
          keptSessionId: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        }));
        const service = new ProfileService(
          { user: { ...user, findUnique } } as any,
          null,
        );

        await expect(
          service.updateProfile(1, { [field]: 'novo@example.com' }, token()),
        ).rejects.toMatchObject(ended);
        expect(user.update).not.toHaveBeenCalled();
      },
    );

    it('still saves a switch, which reads nothing about the account', async () => {
      const { service, user } = makeService();

      await service.updateProfile(1, { vibration: false }, token());

      expect(user.update).toHaveBeenCalledTimes(1);
    });

    it('lets the session that changed the password go on', async () => {
      const { service, user } = await withPassword('antiga1', {
        tokenVersion: 1,
        keptSessionId: 'this-session',
      });

      await service.changePassword(1, change, token());

      expect(user.updateMany).toHaveBeenCalledTimes(1);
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
    expect(user.updateMany).not.toHaveBeenCalled();
  });
});
