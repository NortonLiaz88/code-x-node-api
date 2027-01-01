import { GetUserModel, UserModel } from 'src/domain/models/user';
import { AddUserRepository } from 'src/data/protocols/db/user/db-add-user-repository';
import { GetAccountByUsernameRepository } from 'src/data/protocols/db/authentication/db-get-account-by-username';
import { GetAccountByEmailRepository } from 'src/data/protocols/db/authentication/db-get-account-by-email';
import {
  GetSessionAccountRepository,
  SessionAccount,
} from 'src/data/protocols/db/authentication/db-get-session-account';
import { endOtherSessions } from 'src/infra/cryptography/session';
import { PrismaClientService } from '../orm/prisma/prisma-client.service';
import { AddUserModel } from 'src/domain/usecases/user/add-user/add-user';
import { DeleteUserRepository } from 'src/data/protocols/db/user/db-delete-user-repository';
import { ExistUserRepository } from 'src/data/protocols/db/user/db-exist-user-repository';
import { UpdateUserRepository } from 'src/data/protocols/db/user/db-update-user-repository';
import { GetPaginatedUsersRepository } from 'src/data/protocols/db/user/db-get-paginated-users-repository';
import { GetUserByIdRepository } from 'src/data/protocols/db/user/db-get-user-by-id-repository';
import {
  PaginationInfo,
  PaginatedResult,
} from 'src/domain/commons/base/pagination.base';
import { OrderedUser } from 'src/domain/usecases/user/get-all-users/get-paginated-users';
import { UpdateUserModel } from 'src/domain/usecases/user/update-user/update-user';
import { CourseLevel, Prisma, User } from '@prisma/client';
import { courseLevelFor } from 'src/data/usecases/user/add-user/course-level';
import { NEW_PROGRESS } from 'src/progress/dto/progress.dto';
import { findOrCreateCourse } from 'src/courses/course-for';

// Never sent to anyone.
const PRIVATE_FIELDS: ('password' | 'tokenVersion' | 'keptSessionId')[] = [
  'password',
  'tokenVersion',
  'keptSessionId',
];

type SessionFields = Partial<Pick<User, 'tokenVersion' | 'keptSessionId'>>;

export class UserPostgresRepository
  implements
    AddUserRepository,
    GetAccountByEmailRepository,
    GetAccountByUsernameRepository,
    GetSessionAccountRepository,
    GetPaginatedUsersRepository,
    GetUserByIdRepository,
    UpdateUserRepository,
    DeleteUserRepository,
    ExistUserRepository
{
  constructor(private readonly ormService: PrismaClientService) {}

  async getPaginatedUsers(
    pagination: PaginationInfo,
    ordering: OrderedUser,
    search?: string,
  ): Promise<PaginatedResult<UserModel>> {
    // Without a search, list everyone (users with no name included).
    const term = search?.toString().trim();
    const where: Prisma.UserWhereInput = term
      ? {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { username: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {};
    const total = await this.ormService.user.count({ where });

    const lastPage = Math.ceil(total / pagination.take);
    const skip = +pagination.take * (+pagination.page - 1);

    const record = await this.ormService.user.findMany({
      orderBy: [
        {
          [ordering.orderBy]: ordering.order,
        },
      ],
      include: {
        profile: true,
        purchases: true,
        schedule: true,
        userCourse: true,
        userPreference: true,
      },
      where,
      distinct: 'id',
      take: +pagination.take,
      skip,
    });

    const meta = {
      total: total,
      lastPage: lastPage,
      currentPage: +pagination.page,
      perPage: +pagination.take,
    };

    const currenData: UserModel[] = record?.map((userData) => {
      const user = {
        ...userData,
        knowledge: CourseLevel[userData.userCourse[0]?.courseLevel],
      };
      delete user.password;
      delete user.tokenVersion;
      delete user.keptSessionId;
      return user;
    });

    const result = {
      data: currenData,
      meta,
    };

    return result;
  }

  async getById(id: number): Promise<GetUserModel> {
    const user = await this.ormService.user.findFirst({
      where: {
        id: id,
      },
    });

    return user ? this.withoutPrivate(user) : null;
  }

  async getSessionAccount(id: number): Promise<SessionAccount | null> {
    return this.ormService.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        tokenVersion: true,
        keptSessionId: true,
        createdAt: true,
        profile: { select: { id: true } },
      },
    });
  }

  async updateUser(
    id: number,
    user: Partial<UpdateUserModel>,
  ): Promise<GetUserModel> {
    // The session fields are never written from outside. A new password
    // ends the user's sessions.
    const fields = this.exclude(
      user as Partial<UpdateUserModel> & SessionFields,
      ['tokenVersion', 'keptSessionId'],
    );
    // An admin corrects the email of a student who lost the old address.
    // What was sent to that address stops working with it: a password
    // reset link, and a code to change the email.
    const before = await this.ormService.user.findUnique({
      where: { id },
      select: { email: true },
    });
    const newEmail =
      fields.email !== undefined && before && fields.email !== before.email;
    const update = this.ormService.user.update({
      where: {
        id: id,
      },
      data: {
        ...fields,
        ...(fields.password
          ? { ...endOtherSessions(), socialLogins: { deleteMany: {} } }
          : {}),
      },
    });
    if (!newEmail) return this.withoutPrivate(await update);

    const [updatedUser] = await this.ormService.$transaction([
      update,
      this.ormService.passwordReset.deleteMany({
        where: { userId: id, usedAt: null },
      }),
      this.ormService.emailChange.updateMany({
        where: { userId: id, usedAt: null, endedAt: null },
        data: { endedAt: new Date() },
      }),
    ]);

    return this.withoutPrivate(updatedUser);
  }

  async add(user: AddUserModel): Promise<GetUserModel> {
    // The course the student chose in sign-up steps 2 and 3. A database
    // without it (a seed that didn't finish) gets it now, with no lessons
    // yet: sign-up still works and nobody lands in a course they didn't pick.
    const course = await findOrCreateCourse(
      this.ormService,
      user.profile.programmingLanguage,
      courseLevelFor(user.profile.knowledge),
    );
    const newUser = await this.ormService.user.create({
      data: {
        email: user.email,
        password: user.password,
        // name: user.name,
        // lastName: user.lastName,
        phoneNumber: user.phoneNumber,
        username: user.username,
        privacyPolicyVersion: user.privacyPolicyVersion,
        privacyConsentAt: new Date(),
        ...(user.socialLogin && {
          socialLogins: { create: user.socialLogin },
        }),
        // The schedule step arrives in MVP 3.
        ...(user.schedule && {
          schedule: {
            create: {
              name: user.schedule.name,
              icon: user.schedule.icon,
              color: user.schedule.color,
              goalCount: +user.schedule.goalCount,
              goalFrequency: +user.schedule.goalFrequency,
              days: user.schedule.days,
              timeSlot: user.schedule.timeSlot,
              remind: user.schedule.remind,
            },
          },
        }),
        profile: {
          create: {
            activeProgrammingLanguage: user.profile.programmingLanguage,
            programmingLanguages: [user.profile.programmingLanguage],
            knowledgeLevel: user.profile.knowledge,
            interests: user.profile.interests,
            motivation: user.profile.motivation,
            destination: user.profile.destination,
            ...(user.profile.anotherInterest && {
              anotherInterest: user.profile.anotherInterest,
            }),
            ...(user.profile.anotherDestination && {
              anotherDestination: user.profile.anotherDestination,
            }),
            // The Account screen needs the statistics from the first day.
            Progress: { create: NEW_PROGRESS },
          },
        },
        userCourse: {
          create: {
            courseId: course.id,
            experience: 0,
            active: true,
            createdAt: new Date(),
            updatedAt: new Date(),
            courseLevel: course.level,
          },
        },
        userPreference: {
          create: {
            chatAnimation: true,
            notification: true,
            soundEffects: true,
            vibration: true,
          },
        },
      },
    });

    return this.withoutPrivate(newUser);
  }

  async getByEmail(email: string): Promise<GetUserModel | null> {
    const user = await this.ormService.user.findUnique({
      where: {
        email: email,
      },
      include: {
        profile: true,
      },
    });

    return user;
  }

  async getByUsername(username: string): Promise<GetUserModel | null> {
    const user = await this.ormService.user.findFirst({
      where: {
        username: username,
      },
      include: {
        profile: true,
      },
    });

    return user ? this.withoutPrivate(user) : null;
  }

  async existUserWithUsername(username: string): Promise<boolean> {
    const userCount = await this.ormService.user.count({
      where: { username: { equals: username, mode: 'insensitive' } },
    });
    return userCount > 0;
  }

  async existUserWithEmail(email: string): Promise<boolean> {
    const userCount = await this.ormService.user.count({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    return userCount > 0;
  }

  async existUserWithPhoneNumber(phoneNumber: string): Promise<boolean> {
    const userCount = await this.ormService.user.count({
      where: { phoneNumber },
    });
    return userCount > 0;
  }

  async deleteUser(id: number): Promise<void> {
    await this.ormService.user.delete({ where: { id } });
  }

  async isEditableUser(id: number): Promise<boolean> {
    const result = await this.ormService.user.findFirst({ where: { id } });
    return result.experience > 0 || result.diamonds > 0;
  }

  async isRemovableUser(id: number): Promise<boolean> {
    const result = await this.ormService.user.findFirst({ where: { id } });
    return result.experience > 0 || result.diamonds > 0;
  }

  private withoutPrivate(user: User): GetUserModel {
    return this.exclude(user, PRIVATE_FIELDS) as GetUserModel;
  }

  exclude<User, Key extends keyof User>(
    user: User,
    keys: Key[],
  ): Omit<User, Key> {
    return Object.fromEntries(
      Object.entries(user).filter(([key]) => !keys.includes(key as Key)),
    ) as Omit<User, Key>;
  }
}
