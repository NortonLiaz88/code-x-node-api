import { Prisma } from '@prisma/client';
import { PrismaEmailChangeStore } from './email-change.store';

const NOW = new Date('2027-01-02T15:00:00Z');
const LIVE = { usedAt: null, endedAt: null };

// The queries the store sends, since the rules live in their conditions.
describe('PrismaEmailChangeStore', () => {
  const makeStore = () => {
    const tx = {
      $queryRaw: jest.fn(),
      emailChange: {
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: 11 }),
        deleteMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ attempts: 3 }),
        findFirst: jest.fn(),
      },
      emailCodeSent: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 21 }),
        deleteMany: jest.fn(),
      },
      passwordReset: { deleteMany: jest.fn() },
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
    };
    const prisma = {
      ...tx,
      $transaction: jest.fn((work: any) =>
        typeof work === 'function' ? work(tx) : Promise.all(work),
      ),
    };
    return { tx, store: new PrismaEmailChangeStore(prisma as any) };
  };

  describe('emailTaken', () => {
    it('looks for the email in any letter case, on other accounts only', async () => {
      const { tx, store } = makeStore();

      await expect(store.emailTaken('Nova@Example.com', 7)).resolves.toBe(
        false,
      );
      tx.user.findFirst.mockResolvedValue({ id: 2 });
      await expect(store.emailTaken('Nova@Example.com', 7)).resolves.toBe(true);

      expect(tx.user.findFirst.mock.calls[0][0].where).toEqual({
        email: { equals: 'Nova@Example.com', mode: 'insensitive' },
        NOT: { id: 7 },
      });
    });
  });

  describe('countTry', () => {
    it('counts the try in the same statement that checks it may be made', async () => {
      const { tx, store } = makeStore();

      await expect(store.countTry(11, NOW, 5)).resolves.toBe(3);

      expect(tx.emailChange.updateMany).toHaveBeenCalledWith({
        where: {
          id: 11,
          ...LIVE,
          expiresAt: { gt: NOW },
          attempts: { lt: 5 },
        },
        data: { attempts: { increment: 1 } },
      });
    });

    it('answers null, and reads nothing more, when no try was counted', async () => {
      const { tx, store } = makeStore();
      tx.emailChange.updateMany.mockResolvedValue({ count: 0 });

      await expect(store.countTry(11, NOW, 5)).resolves.toBeNull();

      expect(tx.emailChange.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('open', () => {
    const request = {
      userId: 7,
      newEmail: 'nova@example.com',
      codeHash: 'h'.repeat(64),
      expiresAt: new Date('2027-01-02T15:15:00Z'),
      addressHash: 'a'.repeat(64),
      now: NOW,
      perHour: 5,
      perDay: 10,
    };

    it('locks the account, ends the earlier request and saves the new one', async () => {
      const { tx, store } = makeStore();

      await expect(store.open(request)).resolves.toEqual({
        requestId: 11,
        sentId: 21,
        userId: 7,
        now: NOW,
      });

      expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain(
        'FOR NO KEY UPDATE',
      );
      expect(tx.emailChange.updateMany).toHaveBeenCalledWith({
        where: { userId: 7, ...LIVE },
        data: { endedAt: NOW },
      });
      const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];
      expect(order(tx.$queryRaw)).toBeLessThan(order(tx.emailChange.count));
      expect(order(tx.emailChange.updateMany)).toBeLessThan(
        order(tx.emailChange.create),
      );
      expect(tx.emailChange.create.mock.calls[0][0].data).toEqual({
        userId: 7,
        newEmail: 'nova@example.com',
        codeHash: request.codeHash,
        expiresAt: request.expiresAt,
        createdAt: NOW,
      });
      expect(tx.emailCodeSent.create.mock.calls[0][0].data).toEqual({
        addressHash: request.addressHash,
        createdAt: NOW,
      });
    });

    it('counts the hour and the day, for the student and for the mailbox', async () => {
      const { tx, store } = makeStore();

      await store.open(request);

      const hourAgo = { gt: new Date('2027-01-02T14:00:00Z') };
      const dayAgo = { gt: new Date('2027-01-01T15:00:00Z') };
      expect(tx.emailChange.count.mock.calls.map(([call]) => call)).toEqual([
        { where: { userId: 7, createdAt: hourAgo } },
        { where: { userId: 7, createdAt: dayAgo } },
      ]);
      expect(tx.emailCodeSent.count.mock.calls.map(([call]) => call)).toEqual([
        { where: { addressHash: request.addressHash, createdAt: hourAgo } },
        { where: { addressHash: request.addressHash, createdAt: dayAgo } },
      ]);
    });

    it.each([
      ['the student in the hour', 'emailChange', [5, 5], 'hour'],
      ['the student in the day', 'emailChange', [0, 10], 'day'],
      ['the mailbox in the hour', 'emailCodeSent', [5, 5], 'hour'],
      ['the mailbox in the day', 'emailCodeSent', [0, 10], 'day'],
      // Who reached both has the longer wait.
      ['the hour and the day', 'emailChange', [5, 10], 'day'],
    ] as const)(
      'writes nothing at the limit of %s, and says which it is',
      async (_, model, counts, limit) => {
        const { tx, store } = makeStore();
        tx[model].count
          .mockResolvedValueOnce(counts[0])
          .mockResolvedValueOnce(counts[1]);

        await expect(store.open(request)).resolves.toBe(limit);

        expect(tx.emailChange.updateMany).not.toHaveBeenCalled();
        expect(tx.emailChange.create).not.toHaveBeenCalled();
        expect(tx.emailCodeSent.create).not.toHaveBeenCalled();
      },
    );

    it('allows the last one before the limit', async () => {
      const { tx, store } = makeStore();
      tx.emailChange.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);
      tx.emailCodeSent.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);

      await expect(store.open(request)).resolves.toMatchObject({
        requestId: 11,
      });
    });
  });

  describe('drop', () => {
    it('deletes what the request wrote and revives the one it replaced', async () => {
      const { tx, store } = makeStore();

      await store.drop({ requestId: 11, sentId: 21, userId: 7, now: NOW });

      expect(tx.emailChange.deleteMany).toHaveBeenCalledWith({
        where: { id: 11 },
      });
      expect(tx.emailCodeSent.deleteMany).toHaveBeenCalledWith({
        where: { id: 21 },
      });
      expect(tx.emailChange.updateMany).toHaveBeenCalledWith({
        where: { userId: 7, usedAt: null, endedAt: NOW },
        data: { endedAt: null },
      });
    });

    it('revives nothing when a newer request came while the email was failing', async () => {
      const { tx, store } = makeStore();
      tx.emailChange.count.mockResolvedValue(1);

      await store.drop({ requestId: 11, sentId: 21, userId: 7, now: NOW });

      expect(tx.emailChange.count).toHaveBeenCalledWith({
        where: { userId: 7, ...LIVE },
      });
      expect(tx.emailChange.deleteMany).toHaveBeenCalled();
      expect(tx.emailCodeSent.deleteMany).toHaveBeenCalled();
      expect(tx.emailChange.updateMany).not.toHaveBeenCalled();
      // Nothing can open a request between the question and the answer.
      const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];
      expect(order(tx.$queryRaw)).toBeLessThan(order(tx.emailChange.count));
    });
  });

  describe('confirm', () => {
    const change = {
      requestId: 11,
      userId: 7,
      newEmail: 'nova@example.com',
      keepSessionId: 'this-phone',
      now: NOW,
    };

    it('uses the code, changes the email, ends the other sessions and the reset links together', async () => {
      const { tx, store } = makeStore();

      await expect(store.confirm(change)).resolves.toBe('changed');

      // The account is locked first, in the order an admin's change does it.
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.emailChange.updateMany.mock.invocationCallOrder[0],
      );
      expect(tx.emailChange.updateMany).toHaveBeenCalledWith({
        where: { id: 11, userId: 7, ...LIVE, expiresAt: { gt: NOW } },
        data: { usedAt: NOW },
      });
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 7 },
        data: {
          email: 'nova@example.com',
          tokenVersion: { increment: 1 },
          keptSessionId: 'this-phone',
        },
      });
      expect(tx.passwordReset.deleteMany).toHaveBeenCalledWith({
        where: { userId: 7, usedAt: null },
      });
    });

    it('changes nothing when the code was used or ended meanwhile', async () => {
      const { tx, store } = makeStore();
      tx.emailChange.updateMany.mockResolvedValue({ count: 0 });

      await expect(store.confirm(change)).resolves.toBe('gone');

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.passwordReset.deleteMany).not.toHaveBeenCalled();
    });

    it('looks for the email in any letter case, on other accounts only', async () => {
      const { tx, store } = makeStore();

      await store.confirm(change);

      expect(tx.user.findFirst.mock.calls[0][0].where).toEqual({
        email: { equals: 'nova@example.com', mode: 'insensitive' },
        NOT: { id: 7 },
      });
    });

    it('changes nothing and ends the request when someone has the email', async () => {
      const { tx, store } = makeStore();
      tx.user.findFirst.mockResolvedValue({ id: 2 });

      await expect(store.confirm(change)).resolves.toBe('taken');

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.emailChange.updateMany).toHaveBeenLastCalledWith({
        where: { id: 11, ...LIVE },
        data: { endedAt: NOW },
      });
    });

    it('answers the same when the database refuses the email at the last moment', async () => {
      const { tx, store } = makeStore();
      tx.user.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(store.confirm(change)).resolves.toBe('taken');
    });

    it('lets any other failure through', async () => {
      const { tx, store } = makeStore();
      tx.user.update.mockRejectedValue(new Error('connection lost'));

      await expect(store.confirm(change)).rejects.toThrow('connection lost');
    });
  });

  it('forgets the requests and the counts made before a moment', async () => {
    const { tx, store } = makeStore();

    await store.forget(NOW);

    const old = { where: { createdAt: { lt: NOW } } };
    expect(tx.emailChange.deleteMany).toHaveBeenCalledWith(old);
    expect(tx.emailCodeSent.deleteMany).toHaveBeenCalledWith(old);
  });
});
