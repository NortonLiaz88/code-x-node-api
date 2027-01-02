import { PrismaPasswordResetStore } from './password-reset.store';

// Both ways of setting a password without the current one end every session.
describe('PrismaPasswordResetStore', () => {
  const everySessionEnds = {
    password: 'new-hash',
    tokenVersion: { increment: 1 },
    keptSessionId: null,
    socialLogins: { deleteMany: {} },
  };
  const makeStore = () => {
    const tx = {
      passwordReset: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({ userId: 7 }),
        deleteMany: jest.fn(),
        create: jest.fn(),
      },
      user: { update: jest.fn() },
      emailCodeSent: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 21 }),
        deleteMany: jest.fn(),
      },
      $queryRaw: jest.fn(),
    };
    const prisma = { ...tx, $transaction: (run: any) => run(tx) };
    return { tx, store: new PrismaPasswordResetStore(prisma as any) };
  };

  it('ends every session when a reset link sets the password', async () => {
    const { tx, store } = makeStore();

    await expect(
      store.consumeAndSetPassword(1, 'new-hash', new Date()),
    ).resolves.toBe(true);

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: everySessionEnds,
    });
  });

  it('changes nothing when the link was already used', async () => {
    const { tx, store } = makeStore();
    tx.passwordReset.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      store.consumeAndSetPassword(1, 'new-hash', new Date()),
    ).resolves.toBe(false);

    expect(tx.user.update).not.toHaveBeenCalled();
  });

  const now = new Date('2027-01-02T12:00:00Z');
  const mailbox = { addressHash: 'hash', now, perHour: 5, perDay: 10 };

  it('counts what the mailbox got in the hour and in the day', async () => {
    const { tx, store } = makeStore();
    tx.emailCodeSent.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);

    await expect(store.replaceToken(7, 'token', now, mailbox)).resolves.toBe(
      21,
    );

    expect(tx.emailCodeSent.count.mock.calls.map(([args]) => args)).toEqual(
      ['2027-01-02T11:00:00Z', '2027-01-01T12:00:00Z'].map((since) => ({
        where: { addressHash: 'hash', createdAt: { gt: new Date(since) } },
      })),
    );
    expect(tx.emailCodeSent.create).toHaveBeenCalledTimes(1);
    expect(tx.passwordReset.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    [5, 5],
    [0, 10],
  ])('changes nothing at the limit: %i and %i', async (hour, day) => {
    const { tx, store } = makeStore();
    tx.emailCodeSent.count
      .mockResolvedValueOnce(hour)
      .mockResolvedValueOnce(day);

    await expect(store.replaceToken(7, 'token', now, mailbox)).resolves.toBe(
      null,
    );

    // The link that was sent before still works.
    expect(tx.passwordReset.deleteMany).not.toHaveBeenCalled();
    expect(tx.passwordReset.create).not.toHaveBeenCalled();
    expect(tx.emailCodeSent.create).not.toHaveBeenCalled();
  });

  it('takes back the count of one link', async () => {
    const { tx, store } = makeStore();

    await store.uncount(21);

    expect(tx.emailCodeSent.deleteMany).toHaveBeenCalledWith({
      where: { id: 21 },
    });
  });

  it('ends every session when an admin sets the password', async () => {
    const { tx, store } = makeStore();

    await store.setPassword(7, 'new-hash');

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: everySessionEnds,
    });
  });
});
