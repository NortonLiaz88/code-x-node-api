import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import {
  Session,
  TUTOR_SESSIONS_CONNECTION,
} from 'src/infra/mongodb/chat/model';
import { fromDate } from 'src/progress/study-day';
import {
  AccessClaims,
  assertCurrentSession,
} from 'src/main/usecases/auth/current-session';

@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaClientService,
    @InjectModel(Session.name, TUTOR_SESSIONS_CONNECTION)
    private readonly sessions: Model<Session>,
  ) {}

  /** Everything stored about the user, for GET /me/export. */
  async exportData(userId: number, token?: AccessClaims) {
    if (token) await assertCurrentSession(this.prisma, token);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        name: true,
        lastName: true,
        phoneNumber: true,
        createdAt: true,
        updatedAt: true,
        diamonds: true,
        experience: true,
        role: true,
        privacyPolicyVersion: true,
        privacyConsentAt: true,
        profile: {
          include: {
            Progress: true,
            studyDays: { select: { day: true }, orderBy: { day: 'asc' } },
            chat: {
              select: {
                referenceId: true,
                name: true,
                topic: true,
                createdAt: true,
                lastMessageAt: true,
                tutorReports: {
                  select: {
                    reason: true,
                    answer: true,
                    question: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
        userPreference: true,
        schedule: { include: { DailyProgress: true } },
        userCourse: {
          include: {
            course: { select: { name: true, language: true, level: true } },
            userActivities: true,
            dailyProgress: true,
          },
        },
        purchases: { include: { item: true } },
        socialLogins: {
          select: { provider: true, providerUserId: true, createdAt: true },
        },
        // Requests to change the email, without the hash of their code.
        emailChanges: {
          select: {
            newEmail: true,
            createdAt: true,
            expiresAt: true,
            usedAt: true,
            endedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        // What the student told us is wrong, with what went with it.
        problemReports: {
          select: {
            id: true,
            kind: true,
            text: true,
            screen: true,
            lessonReferenceId: true,
            lessonRecordId: true,
            lessonVersion: true,
            appVersion: true,
            androidVersion: true,
            deviceModel: true,
            createdAt: true,
            resolvedAt: true,
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('User Not Found');
    }

    const chats = user.profile?.chat ?? [];
    const sessions = await this.sessions
      .find({ id: { $in: referenceIds(chats) } })
      .lean()
      .exec();
    const messagesBySession = new Map(
      sessions.map((session) => [
        session.id,
        // The tutor's own instructions are not the student's data.
        session.messages
          .filter((message) => message.role !== 'system')
          .map(({ role, content }) => ({ role, content })),
      ]),
    );

    const { profile, ...account } = user;
    return {
      exportedAt: new Date().toISOString(),
      account,
      profile: profile && {
        ...profile,
        chat: undefined,
        studyDays: profile.studyDays?.map(({ day }) => fromDate(day)),
      },
      chats: chats.map((chat) => ({
        ...chat,
        messages: messagesBySession.get(chat.referenceId) ?? [],
      })),
    };
  }

  /**
   * Deletes the account and everything linked to it, tutor sessions
   * included. Mongo goes first: if Postgres then fails, the account still
   * exists and the student can try again.
   */
  async deleteAccount(userId: number, token?: AccessClaims): Promise<void> {
    if (token) await assertCurrentSession(this.prisma, token);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        profile: {
          select: { id: true, chat: { select: { referenceId: true } } },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('User Not Found');
    }

    const chats = user.profile?.chat ?? [];
    if (chats.length) {
      await this.sessions
        .deleteMany({ id: { $in: referenceIds(chats) } })
        .exec();
    }

    const profileId = user.profile?.id ?? -1;
    const ownCourse = { userCourse: { userId } };
    await this.prisma.$transaction([
      this.prisma.userActivity.deleteMany({ where: ownCourse }),
      this.prisma.dailyProgress.deleteMany({
        where: { OR: [ownCourse, { schedule: { userId } }] },
      }),
      this.prisma.userCourse.deleteMany({ where: { userId } }),
      this.prisma.schedule.deleteMany({ where: { userId } }),
      this.prisma.purchase.deleteMany({ where: { userId } }),
      // The emails about them hold no name, email or phone.
      this.prisma.problemReport.deleteMany({ where: { userId } }),
      this.prisma.userPreference.deleteMany({ where: { userId } }),
      this.prisma.progress.deleteMany({ where: { profileId } }),
      // Replies and tutor metrics go with their chat (ON DELETE CASCADE).
      this.prisma.chat.deleteMany({ where: { profileId } }),
      // Study days go with the profile (ON DELETE CASCADE).
      this.prisma.profile.deleteMany({ where: { userId } }),
      // The beta list holds the email in lower case, without an account.
      this.prisma.waitlistEntry.deleteMany({
        where: { email: user.email.trim().toLowerCase() },
      }),
      // Password resets and requests to change the email go with the user
      // (ON DELETE CASCADE).
      this.prisma.user.delete({ where: { id: userId } }),
    ]);
  }
}

const referenceIds = (chats: { referenceId: string | null }[]) =>
  chats.map((chat) => chat.referenceId).filter((id): id is string => !!id);
