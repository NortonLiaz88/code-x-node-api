import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityType, Prisma } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { NEW_PROGRESS } from '../dto/progress.dto';
import { asDate, fromDate, monthRange, studyDayOf } from '../study-day';

/** The Prisma client, or a transaction opened on it. */
export type Db = Prisma.TransactionClient;

/** Counts the day of `at` as a study day. A day already counted stays one. */
export const markStudyDay = async (db: Db, profileId: number, at: Date) => {
  await db.studyDay.createMany({
    data: [{ profileId, day: asDate(studyDayOf(at)) }],
    skipDuplicates: true,
  });
};

@Injectable()
export class ProgressRepository {
  constructor(private readonly prismaService: PrismaClientService) {}

  /**
   * Runs `work` in a transaction that holds a lock on the student's row, so
   * two requests from the same student run one after the other. It must be
   * READ COMMITTED: the one that waited then sees what the first one saved.
   */
  public async oneAtATime<T>(
    userId: number,
    work: (tx: Db) => Promise<T>,
  ): Promise<T> {
    return await this.prismaService.$transaction(
      async (tx: Db) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
        return await work(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  public async profileIdOf(
    userId: number,
    db: Db = this.prismaService,
  ): Promise<number> {
    const profile = await db.profile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Profile not found');
    }
    return profile.id;
  }

  /** The progress row. Sign-up creates it, and a migration did for older accounts. */
  public async findOrCreate(profileId: number, db: Db = this.prismaService) {
    const progress = await db.progress.findUnique({ where: { profileId } });
    if (progress) {
      return progress;
    }
    // An account made by an older API version while this one was deploying.
    await db.progress.createMany({
      data: [{ ...NEW_PROGRESS, profileId }],
      skipDuplicates: true,
    });
    return await db.progress.findUnique({ where: { profileId } });
  }

  public async addReward(
    profileId: number,
    reward: { diamonds: number; experience: number },
    db: Db = this.prismaService,
  ) {
    await this.findOrCreate(profileId, db);
    await db.progress.update({
      where: { profileId },
      data: {
        accumulatedDiamonds: { increment: reward.diamonds },
        accumulatedExpirience: { increment: reward.experience },
      },
    });
  }

  /** Every day the student studied, as YYYY-MM-DD, oldest first. */
  public async studyDays(
    profileId: number,
    db: Db = this.prismaService,
  ): Promise<string[]> {
    const rows = await db.studyDay.findMany({
      where: { profileId },
      select: { day: true },
      orderBy: { day: 'asc' },
    });
    return rows.map((row: { day: Date }) => fromDate(row.day));
  }

  /** Counted from the answers and conversations, so they can't drift. */
  public async countActivity(userId: number, profileId: number) {
    // A shown answer is a row too, but not something the student answered.
    // Nor is an explanation that was read.
    const ownAnswers = {
      userCourse: { userId },
      revealed: false,
      activity: { type: { not: ActivityType.explanation } },
    };
    const [exercises, done, chat] = await Promise.all([
      this.prismaService.userActivity.count({ where: ownAnswers }),
      this.prismaService.userActivity.count({
        where: { ...ownAnswers, correct: true },
      }),
      this.prismaService.chat.count({
        where: { profileId, lastMessageAt: { not: null } },
      }),
    ]);
    return { exercises, done, chat };
  }

  public async findUserProgress(userId: number) {
    const profile = await this.prismaService.profile.findUnique({
      where: {
        userId: userId,
      },
    });

    const userProgress = await this.prismaService.progress.findMany({
      where: {
        profileId: profile.id,
      },
    });

    return userProgress;
  }

  /** The study days of a month of the current year, as YYYY-MM-DD. */
  public async getActivityMonthCalendar(
    userId: number,
    month: number,
    now = new Date(),
  ) {
    const year = +studyDayOf(now).slice(0, 4);
    const [from, to] = monthRange(year, month);
    const rows = await this.prismaService.studyDay.findMany({
      where: { profile: { userId }, day: { gte: from, lt: to } },
      select: { day: true },
      orderBy: { day: 'asc' },
    });
    return rows.map((row: { day: Date }) => fromDate(row.day));
  }

  public async getTimeSlot(userId: number) {
    const timeSlot = await this.prismaService.schedule.findFirst({
      where: {
        user: {
          id: userId,
        },
      },
      select: {
        timeSlot: true,
      },
    });

    return timeSlot;
  }
}
