import { PrismaPasswordResetStore } from './password-reset.store';

// Both ways of setting a password without the current one end every session.
describe('PrismaPasswordResetStore', () => {
  const everySessionEnds = {
    password: 'new-hash',
    tokenVersion: { increment: 1 },
    keptSessionId: null,
  };
  const makeStore = () => {
    const tx = {
      passwordReset: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({ userId: 7 }),
      },
      user: { update: jest.fn() },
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

  it('ends every session when an admin sets the password', async () => {
    const { tx, store } = makeStore();

    await store.setPassword(7, 'new-hash');

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: everySessionEnds,
    });
  });
});
