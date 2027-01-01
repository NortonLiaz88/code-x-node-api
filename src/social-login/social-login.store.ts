import { Injectable } from '@nestjs/common';
import { SocialProvider } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { ProviderAccount } from './providers';

/** A trip whose provider answered and whose app showed the code. */
export type FinishedAttempt = {
  id: number;
  provider: SocialProvider;
  providerUserId: string;
  email: string | null;
};

export type ExistingAccount = {
  id: number;
  email: string;
  password: string;
  socialLogins: { provider: SocialProvider }[];
};

const FINISHED = {
  id: true,
  provider: true,
  providerUserId: true,
  email: true,
} as const;

/** Each step is one statement with its conditions, so it happens once. */
@Injectable()
export class SocialLoginStore {
  constructor(private readonly prisma: PrismaClientService) {}

  async open(
    provider: SocialProvider,
    stateHash: string,
    secretHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.prisma.socialAttempt.create({
      data: { provider, stateHash, secretHash, expiresAt },
    });
  }

  async isWaiting(
    provider: SocialProvider,
    stateHash: string,
    now: Date,
  ): Promise<boolean> {
    const count = await this.prisma.socialAttempt.count({
      where: { provider, stateHash, codeHash: null, expiresAt: { gt: now } },
    });
    return count === 1;
  }

  /** The provider said who it is. False when the trip ended meanwhile. */
  async returned(
    provider: SocialProvider,
    stateHash: string,
    account: ProviderAccount,
    codeHash: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.socialAttempt.updateMany({
      where: { provider, stateHash, codeHash: null, expiresAt: { gt: now } },
      data: { codeHash, providerUserId: account.id, email: account.email },
    });
    return count === 1;
  }

  /** Trades the code, once, and only for the app that started the trip. */
  async finish(
    secretHash: string,
    codeHash: string,
    now: Date,
    expiresAt: Date,
  ): Promise<FinishedAttempt | null> {
    const { count } = await this.prisma.socialAttempt.updateMany({
      where: { secretHash, codeHash, finishedAt: null, expiresAt: { gt: now } },
      data: { finishedAt: now, expiresAt },
    });
    return count === 1 ? this.finished(secretHash, now) : null;
  }

  async finished(
    secretHash: string,
    now: Date,
  ): Promise<FinishedAttempt | null> {
    return this.prisma.socialAttempt.findFirst({
      where: {
        secretHash,
        finishedAt: { not: null },
        usedAt: null,
        expiresAt: { gt: now },
      },
      select: FINISHED,
    }) as Promise<FinishedAttempt | null>;
  }

  /** Takes a finished trip for a sign-up, so two sent together make one. */
  async claim(id: number, now: Date): Promise<boolean> {
    const { count } = await this.prisma.socialAttempt.updateMany({
      where: { id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return count === 1;
  }

  /** A sign-up with something to fix can be sent again. */
  async release(id: number): Promise<void> {
    await this.prisma.socialAttempt.updateMany({
      where: { id },
      data: { usedAt: null },
    });
  }

  async discard(id: number): Promise<void> {
    await this.prisma.socialAttempt.deleteMany({ where: { id } });
  }

  async ownerOf(
    provider: SocialProvider,
    providerUserId: string,
  ): Promise<number | null> {
    const login = await this.prisma.socialLogin.findUnique({
      where: { provider_providerUserId: { provider, providerUserId } },
      select: { userId: true },
    });
    return login?.userId ?? null;
  }

  async accountWithEmail(email: string): Promise<ExistingAccount | null> {
    const users = await this.prisma.user.findMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: {
        id: true,
        email: true,
        password: true,
        socialLogins: { select: { provider: true } },
      },
    });
    // The query reads _ and % as wildcards, so the address is compared again.
    const same = users.filter(
      (user) => user.email.toLowerCase() === email.toLowerCase(),
    );
    return same.find((user) => user.email === email) ?? same[0] ?? null;
  }

  /**
   * Links the provider's account to the student's. Another account of the
   * same provider linked before gives its place to this one.
   */
  async link(attempt: FinishedAttempt, userId: number, now: Date) {
    const { id, provider, providerUserId } = attempt;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.socialAttempt.updateMany({
        where: { id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (count !== 1) return false;
      await tx.socialLogin.upsert({
        where: { userId_provider: { userId, provider } },
        create: { userId, provider, providerUserId },
        update: { providerUserId, createdAt: now },
      });
      await tx.socialAttempt.delete({ where: { id } });
      return true;
    });
  }

  async forget(now: Date): Promise<void> {
    await this.prisma.socialAttempt.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }
}
