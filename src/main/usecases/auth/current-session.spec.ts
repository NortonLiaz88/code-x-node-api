import { assertCurrentSession } from './current-session';

const created = new Date('2026-06-01T12:00:00Z');
const createdAt = Math.floor(created.getTime() / 1000);

describe('assertCurrentSession', () => {
  const check = (account: object | null, claims: object) => {
    const prisma = { user: { findUnique: jest.fn(async () => account) } };
    return assertCurrentSession(prisma as any, {
      payload: { id: 7 },
      iat: createdAt + 60,
      ...claims,
    });
  };
  const account = (state: object = {}) => ({
    tokenVersion: 2,
    keptSessionId: null,
    createdAt: created,
    ...state,
  });
  const ended = {
    response: {
      statusCode: 401,
      error: 'SESSION_ENDED',
      message: expect.stringContaining('Entre de novo'),
    },
  };

  it('reads the account of the token', async () => {
    const prisma = { user: { findUnique: jest.fn(async () => account()) } };

    await assertCurrentSession(prisma as any, { payload: { id: 7 }, ver: 2 });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      select: { tokenVersion: true, keptSessionId: true, createdAt: true },
    });
  });

  it('passes a token of the current password version', async () => {
    await expect(check(account(), { ver: 2 })).resolves.toBeUndefined();
  });

  it('refuses a token of an earlier version', async () => {
    await expect(check(account(), { ver: 1 })).rejects.toMatchObject(ended);
  });

  it('passes the session that changed the password, with its earlier version', async () => {
    await expect(
      check(account({ keptSessionId: 'this' }), { ver: 1, sid: 'this' }),
    ).resolves.toBeUndefined();
  });

  it('refuses another session of that earlier version', async () => {
    await expect(
      check(account({ keptSessionId: 'this' }), { ver: 1, sid: 'other' }),
    ).rejects.toMatchObject(ended);
  });

  it('counts a token without a version as the first one', async () => {
    await expect(
      check(account({ tokenVersion: 0 }), {}),
    ).resolves.toBeUndefined();
    await expect(check(account(), {})).rejects.toMatchObject(ended);
  });

  it('refuses a token made before the account existed', async () => {
    await expect(
      check(account(), { ver: 2, iat: createdAt - 1 }),
    ).rejects.toMatchObject(ended);
    await expect(
      check(account(), { ver: 2, iat: createdAt }),
    ).resolves.toBeUndefined();
  });

  it('refuses a token whose account is gone', async () => {
    await expect(check(null, { ver: 2 })).rejects.toMatchObject(ended);
  });
});
