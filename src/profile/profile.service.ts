import { hasPassword } from 'src/infra/cryptography/no-password';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { UpdateScheduleFormDTO } from './dto/update-schedule.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { endOtherSessions } from 'src/infra/cryptography/session';
import {
  AccessClaims,
  assertCurrentSession,
} from 'src/main/usecases/auth/current-session';
import { Prisma } from '@prisma/client';
import {
  FieldErrorDto,
  UNIQUE_FIELDS,
  fieldConflict,
  takenField,
} from 'src/main/dto/error/field-errors';
import {
  SESSION_ENDED,
  SessionOverException,
} from 'src/main/dto/auth/session-over';
import * as bcrypt from 'bcrypt';
import { sameAddress } from 'src/email-change/email-change.code';
import { ProgressService } from 'src/progress/progress.service';

const ACCOUNT_FIELDS = {
  id: true,
  username: true,
  email: true,
  phoneNumber: true,
  updatedAt: true,
  userPreference: true,
} as const;

/** What PATCH /profile/me says next to an email that is not the account's. */
export const EMAIL_NEEDS_CODE =
  'O email agora é trocado com um código. Atualize o app e use “Trocar email”.';

// The account fields PATCH /profile/me writes. The email is not one of them.
const CHANGED_HERE = UNIQUE_FIELDS.filter((field) => field !== 'email');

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
        socialLogins: { select: { provider: true } },
      },
    });
    // Deleted within the hour that the access token still lives.
    if (!user) {
      throw new SessionOverException(SESSION_ENDED);
    }

    const progress = user.profile
      ? await this.progressService.summary(id, user.profile.id)
      : null;
    // Never send the password hash or the session fields.
    /* eslint-disable @typescript-eslint/no-unused-vars */
    const { password, tokenVersion, keptSessionId, socialLogins, ...account } =
      user;
    /* eslint-enable @typescript-eslint/no-unused-vars */
    // One balance: `diamonds` repeats it, whatever the old column holds.
    const diamonds = progress?.accumulatedDiamonds ?? 0;
    return {
      ...account,
      diamonds,
      progress,
      // How the student can sign in: the app asks for the current password
      // only when there is one.
      hasPassword: hasPassword(password),
      socialLogins: (socialLogins ?? []).map(({ provider }) => provider),
    };
  }

  // Changes username and phone; a value someone else has gets a 409 naming
  // each taken field. A new username or phone is refused to a session that
  // is over. The email is not changed here: that needs the code sent by
  // POST /profile/me/email-change. The app may still send the email the
  // account has, which passes and writes nothing.
  public async updateProfile(
    userId: number,
    data: UpdateProfileDto,
    token?: AccessClaims,
  ) {
    if (token && UNIQUE_FIELDS.some((field) => data[field] !== undefined)) {
      await assertCurrentSession(this.prismaService, token);
    }
    if (data.email !== undefined) {
      const account = await this.prismaService.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (!account) throw new NotFoundException('User not found');
      if (!sameAddress(data.email, account.email)) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [EMAIL_NEEDS_CODE],
          fields: [{ field: 'email', message: EMAIL_NEEDS_CODE }],
        });
      }
    }
    const changes = Object.fromEntries(
      CHANGED_HERE.filter((field) => data[field] !== undefined).map((field) => [
        field,
        data[field].trim(),
      ]),
    ) as UpdateProfileDto;

    const taken: FieldErrorDto[] = [];
    for (const field of CHANGED_HERE) {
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
    token?: AccessClaims,
  ) {
    if (token) await assertCurrentSession(this.prismaService, token);
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const wrongPassword = () => {
      const message = 'A senha atual não confere.';
      return new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [message],
        fields: [{ field: 'currentPassword', message }],
      });
    };
    const matches = await bcrypt.compare(data.currentPassword, user.password);
    if (!matches) throw wrongPassword();

    // Only while the password is still the one that was compared: of two
    // changes sent together, the second no longer has the current password.
    const { count } = await this.prismaService.user.updateMany({
      where: { id: userId, password: user.password },
      data: {
        password: await bcrypt.hash(data.newPassword, 10),
        ...endOtherSessions(token?.sid),
      },
    });
    if (count !== 1) throw wrongPassword();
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
}
