import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { UpdateScheduleFormDTO } from './dto/update-schedule.dto';
import { UpdateAccountDTO } from './dto/update-account.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { endOtherSessions } from 'src/infra/cryptography/session';
import { Prisma } from '@prisma/client';
import {
  FieldErrorDto,
  UNIQUE_FIELDS,
  fieldConflict,
  takenField,
} from 'src/main/dto/error/field-errors';
import * as bcrypt from 'bcrypt';
import { ProgressService } from 'src/progress/progress.service';

const ACCOUNT_FIELDS = {
  id: true,
  username: true,
  email: true,
  phoneNumber: true,
  updatedAt: true,
  userPreference: true,
} as const;

const PREFERENCE_FIELDS = [
  'soundEffects',
  'vibration',
  'chatAnimation',
] as const;

@Injectable()
export class ProfileService {
  constructor(
    private readonly prismaService: PrismaClientService,
    private readonly progressService: ProgressService,
  ) {}

  public async getProfile(id: number) {
    const user = await this.prismaService.user.findUnique({
      where: {
        id: id,
      },
      include: {
        profile: true,
        userPreference: true,
      },
    });

    const progress = user.profile
      ? await this.progressService.summary(id, user.profile.id)
      : null;
    // Never send the password hash or the session fields.
    /* eslint-disable @typescript-eslint/no-unused-vars */
    const { password, tokenVersion, keptSessionId, ...account } = user;
    /* eslint-enable @typescript-eslint/no-unused-vars */
    // One balance: `diamonds` repeats it, whatever the old column holds.
    const diamonds = progress?.accumulatedDiamonds ?? 0;
    return { ...account, diamonds, progress };
  }

  // Changes username, email and phone; a value someone else has gets a
  // 409 naming each taken field.
  public async updateProfile(userId: number, data: UpdateProfileDto) {
    const changes = Object.fromEntries(
      UNIQUE_FIELDS.filter((field) => data[field] !== undefined).map(
        (field) => [field, data[field].trim()],
      ),
    ) as UpdateProfileDto;

    const taken: FieldErrorDto[] = [];
    for (const field of UNIQUE_FIELDS) {
      if (changes[field] === undefined) continue;
      const other = await this.prismaService.user.findFirst({
        where: { [field]: changes[field], NOT: { id: userId } },
        select: { id: true },
      });
      if (other) taken.push(takenField(field));
    }
    if (taken.length) throw fieldConflict(taken);

    const preferences = Object.fromEntries(
      PREFERENCE_FIELDS.filter((field) => data[field] !== undefined).map(
        (field) => [field, data[field]],
      ),
    );
    const update: Prisma.UserUpdateInput = { ...changes };
    if (Object.keys(preferences).length) {
      // Older accounts may have no preference row yet.
      update.userPreference = {
        upsert: { create: preferences, update: preferences },
      };
    }

    try {
      const user = await this.prismaService.user.update({
        where: { id: userId },
        data: update,
        select: ACCOUNT_FIELDS,
      });
      return user;
    } catch (err) {
      // Someone took the value between the check and the update.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const target = [err.meta?.target ?? []].flat().map(String);
        throw fieldConflict(
          UNIQUE_FIELDS.filter((field) => target.includes(field)).map(
            takenField,
          ),
        );
      }
      throw err;
    }
  }

  // Needs the current password, so a phone left unlocked can't change it.
  // Every other session of the student ends; the one that asked stays.
  public async changePassword(
    userId: number,
    data: ChangePasswordDto,
    sessionId?: string,
  ) {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const matches = await bcrypt.compare(data.currentPassword, user.password);
    if (!matches) {
      const message = 'A senha atual não confere.';
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [message],
        fields: [{ field: 'currentPassword', message }],
      });
    }

    await this.prismaService.user.update({
      where: { id: userId },
      data: {
        password: await bcrypt.hash(data.newPassword, 10),
        ...endOtherSessions(sessionId),
      },
    });
  }

  public async getUserSchedule(userId: number) {
    const schedule = await this.prismaService.schedule.findFirst({
      where: {
        user: {
          id: userId,
        },
      },
      orderBy: {
        id: 'desc',
      },
    });

    return schedule;
  }

  public async updateUserSchedule(
    userId: number,
    scheduleId: number,
    data: UpdateScheduleFormDTO,
  ) {
    const owned = await this.prismaService.schedule.findFirst({
      where: { id: +scheduleId, userId },
    });
    if (!owned) {
      throw new NotFoundException('Schedule not found');
    }

    const schedule = await this.prismaService.schedule.update({
      where: {
        id: +scheduleId,
      },
      data: {
        name: data.name,
        icon: data.icon,
        color: data.color,
        goalCount: +data.goalCount,
        goalFrequency: +data.goalFrequency,
        days: {
          set: data.days,
        },
        timeSlot: data.timeSlot,
        remind: data.remind,
      },
    });

    return schedule;
  }

  // Sets the password too, so it ends the other sessions like changePassword.
  public async updateUserAccount(
    userId: number,
    data: UpdateAccountDTO,
    sessionId?: string,
  ) {
    const hashedPassword = await bcrypt.hash(data.password, 10);
    await this.prismaService.user.update({
      where: {
        id: userId,
      },
      data: {
        username: data.username,
        email: data.email,
        password: hashedPassword,
        ...endOtherSessions(sessionId),
        userPreference: {
          update: {
            soundEffects: data.soundEffects,
            vibration: data.hapticFeedback,
            notification: data.notifications,
            chatAnimation: data.animations,
          },
        },
      },
    });
  }
}
