import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { endOtherSessions } from 'src/infra/cryptography/session';

export type EmailChangeRow = {
  id: number;
  newEmail: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
};

export type NewRequest = {
  userId: number;
  newEmail: string;
  codeHash: string;
  expiresAt: Date;
  /** Keyed hash of the address the code goes to. */
  addressHash: string;
  now: Date;
  /** The most codes in the hour and in the day before `now`. */
  perHour: number;
  perDay: number;
};

/** What a request wrote, to take it back when no email left. */
export type OpenedRequest = {
  requestId: number;
  sentId: number;
  userId: number;
  /** When it was opened: the earlier request ended at this moment. */
  now: Date;
};

export type Confirmation = {
  requestId: number;
  userId: number;
  newEmail: string;
  /** The session that typed the code; it stays signed in. */
  keepSessionId?: string;
  now: Date;
};

export interface EmailChangeStore {
  findUser(userId: number): Promise<{ id: number; email: string } | null>;
  /** Whether another account has this email, in any letter case. */
  emailTaken(email: string, exceptUserId: number): Promise<boolean>;
  /**
   * Saves a request and ends the account's earlier one, unless the student
   * or the mailbox already got as many codes as allowed: in the `hour`, or
   * in the `day`. One request of an account at a time.
   */
  open(request: NewRequest): Promise<OpenedRequest | 'hour' | 'day'>;
  /**
   * Takes back a request whose email never left. The request it took the
   * place of works again: its code is in the student's mailbox. Not when a
   * newer request came meanwhile, since one works at a time.
   */
  drop(opened: OpenedRequest): Promise<void>;
  /** The request that is neither used nor ended, even when it is too old. */
  findLive(userId: number): Promise<EmailChangeRow | null>;
  /**
   * Counts one try at a code that still works, and answers how many it has
   * had. Null when it has no try left, is too old, was used or was ended:
   * nothing is counted then. One statement, so tries sent together can't
   * pass the limit.
   */
  countTry(requestId: number, now: Date, max: number): Promise<number | null>;
  /**
   * Uses the code and changes the email together. The other sessions end,
   * and so do the account's password reset links. `gone` when the code was
   * used or ended meanwhile; `taken` when someone else got the email, and
   * the request ends.
   */
  confirm(change: Confirmation): Promise<'changed' | 'gone' | 'taken'>;
  /** Deletes the requests and the counts made before `before`. */
  forget(before: Date): Promise<void>;
}

export const EMAIL_CHANGE_STORE = Symbol('EMAIL_CHANGE_STORE');

const LIVE = { usedAt: null, endedAt: null };

const insensitive = (email: string) => ({
  equals: email,
  mode: 'insensitive' as const,
});

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

/** What changes an account's email or its requests goes one at a time. */
const lockUser = (tx: Prisma.TransactionClient, userId: number) =>
  tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

/** Thrown inside a transaction, so what it did is undone. */
class EmailTaken extends Error {}

@Injectable()
export class PrismaEmailChangeStore implements EmailChangeStore {
  constructor(private readonly prisma: PrismaClientService) {}

  findUser(userId: number) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
  }

  async emailTaken(email: string, exceptUserId: number) {
    const other = await this.prisma.user.findFirst({
      where: { email: insensitive(email), NOT: { id: exceptUserId } },
      select: { id: true },
    });
    return other !== null;
  }

  open(request: NewRequest) {
    const { userId, addressHash, now } = request;
    const since = (ms: number) => ({ gt: new Date(now.getTime() - ms) });
    const HOUR = 60 * 60_000;
    return this.prisma.$transaction(async (tx) => {
      // The account's requests go one at a time: two sent together can't
      // both count as the last one allowed, or both stay alive.
      await lockUser(tx, userId);

      const counts = await Promise.all([
        tx.emailChange.count({ where: { userId, createdAt: since(HOUR) } }),
        tx.emailChange.count({
          where: { userId, createdAt: since(24 * HOUR) },
        }),
        tx.emailCodeSent.count({
          where: { addressHash, createdAt: since(HOUR) },
        }),
        tx.emailCodeSent.count({
          where: { addressHash, createdAt: since(24 * HOUR) },
        }),
      ]);
      const [studentHour, studentDay, addressHour, addressDay] = counts;
      // The day first: who reached both has the longer wait.
      if (Math.max(studentDay, addressDay) >= request.perDay) {
        return 'day' as const;
      }
      if (Math.max(studentHour, addressHour) >= request.perHour) {
        return 'hour' as const;
      }

      await tx.emailChange.updateMany({
        where: { userId, ...LIVE },
        data: { endedAt: now },
      });
      const created = await tx.emailChange.create({
        data: {
          userId,
          newEmail: request.newEmail,
          codeHash: request.codeHash,
          expiresAt: request.expiresAt,
          createdAt: now,
        },
        select: { id: true },
      });
      const sent = await tx.emailCodeSent.create({
        data: { addressHash, createdAt: now },
        select: { id: true },
      });
      return { requestId: created.id, sentId: sent.id, userId, now };
    });
  }

  async drop({ requestId, sentId, userId, now }: OpenedRequest) {
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      await tx.emailChange.deleteMany({ where: { id: requestId } });
      await tx.emailCodeSent.deleteMany({ where: { id: sentId } });
      // The email can take seconds to fail, and the student may have asked
      // for another code by then.
      const newer = await tx.emailChange.count({ where: { userId, ...LIVE } });
      if (newer > 0) return;
      await tx.emailChange.updateMany({
        where: { userId, usedAt: null, endedAt: now },
        data: { endedAt: null },
      });
    });
  }

  findLive(userId: number) {
    return this.prisma.emailChange.findFirst({
      where: { userId, ...LIVE },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        newEmail: true,
        codeHash: true,
        expiresAt: true,
        attempts: true,
      },
    });
  }

  async countTry(requestId: number, now: Date, max: number) {
    const { count } = await this.prisma.emailChange.updateMany({
      where: {
        id: requestId,
        ...LIVE,
        expiresAt: { gt: now },
        attempts: { lt: max },
      },
      data: { attempts: { increment: 1 } },
    });
    if (count !== 1) return null;
    const row = await this.prisma.emailChange.findUnique({
      where: { id: requestId },
      select: { attempts: true },
    });
    return row?.attempts ?? null;
  }

  async confirm(change: Confirmation) {
    const { requestId, userId, newEmail, now } = change;
    try {
      return await this.prisma.$transaction(async (tx) => {
        // The account first, as an admin's change of it does: the other way
        // round the two could wait for each other.
        await lockUser(tx, userId);
        const used = await tx.emailChange.updateMany({
          where: { id: requestId, userId, ...LIVE, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (used.count !== 1) return 'gone' as const;

        const other = await tx.user.findFirst({
          where: { email: insensitive(newEmail), NOT: { id: userId } },
          select: { id: true },
        });
        if (other) throw new EmailTaken();

        await tx.user.update({
          where: { id: userId },
          data: { email: newEmail, ...endOtherSessions(change.keepSessionId) },
        });
        // A link that went to the old address must not set the password.
        await tx.passwordReset.deleteMany({
          where: { userId, usedAt: null },
        });
        return 'changed' as const;
      });
    } catch (err) {
      // Someone has the email, seen here or by the database's own index
      // at the last moment. The code was for an address that can't be had.
      if (!(err instanceof EmailTaken) && !isUniqueViolation(err)) throw err;
      await this.prisma.emailChange.updateMany({
        where: { id: requestId, ...LIVE },
        data: { endedAt: now },
      });
      return 'taken';
    }
  }

  async forget(before: Date) {
    const old = { createdAt: { lt: before } };
    await this.prisma.$transaction([
      this.prisma.emailChange.deleteMany({ where: old }),
      this.prisma.emailCodeSent.deleteMany({ where: old }),
    ]);
  }
}
