import { Injectable } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { endOtherSessions } from 'src/infra/cryptography/session';

export type ResetRow = {
  id: number;
  userId: number;
  expiresAt: Date;
  usedAt: Date | null;
  user: { email: string };
};

/** How many links one mailbox can get: see src/email-change. */
export type MailboxCount = {
  addressHash: string;
  now: Date;
  perHour: number;
  perDay: number;
};

export interface PasswordResetStore {
  findUserByEmail(email: string): Promise<{ id: number; email: string } | null>;
  userExists(userId: number): Promise<boolean>;
  // Saves a new token and drops the user's earlier unused ones. Answers the
  // id of the count of this link; null, and nothing changes, when the mailbox
  // already got as many as allowed.
  replaceToken(
    userId: number,
    tokenHash: string,
    expiresAt: Date,
    mailbox: MailboxCount,
  ): Promise<number | null>;
  // A link whose email never left doesn't count.
  uncount(sentId: number): Promise<void>;
  findToken(tokenHash: string): Promise<ResetRow | null>;
  // Marks the token used and sets the password together, which ends every
  // session of the user and unlinks Google, GitHub and Facebook. False when the token was used in the meantime.
  consumeAndSetPassword(
    resetId: number,
    passwordHash: string,
    now: Date,
  ): Promise<boolean>;
  // Sets the password, ends every session of the user and unlinks Google,
  // GitHub and Facebook.
  setPassword(userId: number, passwordHash: string): Promise<void>;
}

export const PASSWORD_RESET_STORE = Symbol('PASSWORD_RESET_STORE');

@Injectable()
export class PrismaPasswordResetStore implements PasswordResetStore {
  constructor(private readonly prisma: PrismaClientService) {}

  findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
  }

  async userExists(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    return user !== null;
  }

  replaceToken(
    userId: number,
    tokenHash: string,
    expiresAt: Date,
    { addressHash, now, perHour, perDay }: MailboxCount,
  ) {
    const HOUR = 60 * 60_000;
    const since = (ms: number) => ({ gt: new Date(now.getTime() - ms) });
    return this.prisma.$transaction(async (tx) => {
      // One at a time for the account, so two sent together are both counted.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
      const hour = await tx.emailCodeSent.count({
        where: { addressHash, createdAt: since(HOUR) },
      });
      const day = await tx.emailCodeSent.count({
        where: { addressHash, createdAt: since(24 * HOUR) },
      });
      if (hour >= perHour || day >= perDay) return null;

      const sent = await tx.emailCodeSent.create({
        data: { addressHash, createdAt: now },
        select: { id: true },
      });
      await tx.passwordReset.deleteMany({ where: { userId, usedAt: null } });
      await tx.passwordReset.create({ data: { userId, tokenHash, expiresAt } });
      return sent.id;
    });
  }

  async uncount(sentId: number) {
    await this.prisma.emailCodeSent.deleteMany({ where: { id: sentId } });
  }

  findToken(tokenHash: string) {
    return this.prisma.passwordReset.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { email: true } },
      },
    });
  }

  consumeAndSetPassword(resetId: number, passwordHash: string, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      const used = await tx.passwordReset.updateMany({
        where: { id: resetId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (used.count !== 1) return false;
      const reset = await tx.passwordReset.findUnique({
        where: { id: resetId },
        select: { userId: true },
      });
      await tx.user.update({
        where: { id: reset.userId },
        data: {
          password: passwordHash,
          ...endOtherSessions(),
          // Sign-up checks no email, so someone else could have made this
          // account with their own Google, GitHub or Facebook. Whoever reads
          // the email owns it: every other way in is closed, and can be
          // linked again.
          socialLogins: { deleteMany: {} },
        },
      });
      return true;
    });
  }

  async setPassword(userId: number, passwordHash: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password: passwordHash,
        ...endOtherSessions(),
        socialLogins: { deleteMany: {} },
      },
    });
  }
}
