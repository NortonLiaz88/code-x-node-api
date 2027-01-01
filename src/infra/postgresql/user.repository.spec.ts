import { UserPostgresRepository } from './user.repository';
import {
  OrderByUser,
  OrderUser,
} from 'src/domain/usecases/user/get-all-users/get-paginated-users';

describe('UserPostgresRepository.getPaginatedUsers', () => {
  const ordering = { orderBy: OrderByUser.CreatedAt, order: OrderUser.Desc };
  const user = (id: number, extra = {}) => ({
    id,
    name: null,
    password: 'hash',
    userCourse: [],
    ...extra,
  });

  const makeRepository = (users: any[]) => {
    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(users.length),
        findMany: jest.fn().mockResolvedValue(users),
      },
    };
    return { prisma, repository: new UserPostgresRepository(prisma as any) };
  };

  it('lists users with no name and no course when there is no search', async () => {
    const { prisma, repository } = makeRepository([user(1), user(2)]);

    const result = await repository.getPaginatedUsers(
      { page: 1, take: 10 },
      ordering,
    );

    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({});
    expect(prisma.user.count).toHaveBeenCalledWith({ where: {} });
    expect(result.data.map((u) => u.id)).toEqual([1, 2]);
    expect(result.data[0]).not.toHaveProperty('password');
    expect(result.meta).toEqual({
      total: 2,
      lastPage: 1,
      currentPage: 1,
      perPage: 10,
    });
  });

  it('searches name, username and email, and counts only the matches', async () => {
    const { prisma, repository } = makeRepository([user(1)]);

    await repository.getPaginatedUsers({ page: 2, take: 5 }, ordering, ' Ana ');

    const where = {
      OR: [
        { name: { contains: 'Ana', mode: 'insensitive' } },
        { username: { contains: 'Ana', mode: 'insensitive' } },
        { email: { contains: 'Ana', mode: 'insensitive' } },
      ],
    };
    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual(where);
    expect(query.skip).toBe(5);
    expect(query.take).toBe(5);
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });
});

describe('UserPostgresRepository.add', () => {
  const KOTLIN_ADVANCED = { id: 32, language: 'Kotlin', level: 'advanced' };

  const makeRepository = (course: object | null) => {
    const tx = {
      $executeRaw: jest.fn(),
      course: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }) => ({ id: 40, ...data })),
      },
    };
    const prisma = {
      user: { create: jest.fn().mockResolvedValue({ id: 1, password: 'h' }) },
      course: { findFirst: jest.fn().mockResolvedValue(course) },
      $transaction: jest.fn((work) => work(tx)),
    };
    return {
      prisma,
      tx,
      repository: new UserPostgresRepository(prisma as any),
    };
  };

  const signUp = (repository: UserPostgresRepository, profile: object) =>
    repository.add({
      email: 'ana@example.com',
      username: 'ana',
      password: 'hash',
      profile: { interests: [], ...profile },
    } as any);

  const enrolmentOf = (prisma: { user: { create: jest.Mock } }) =>
    prisma.user.create.mock.calls[0][0].data.userCourse.create;

  it('creates the progress row with the profile, starting at zero', async () => {
    const { prisma, repository } = makeRepository({ id: 1, level: 'beginner' });

    await signUp(repository, { programmingLanguage: 'Python' });

    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.profile.create.Progress).toEqual({
      create: {
        consecutiveDays: 0,
        exercises: 0,
        chat: 0,
        accumulatedDiamonds: 0,
        accumulatedExpirience: 0,
        done: 0,
        accumulatedTime: 0,
      },
    });
  });

  it('enrols the student in the course of the language and level they chose', async () => {
    const { prisma, repository } = makeRepository(KOTLIN_ADVANCED);

    await signUp(repository, {
      programmingLanguage: 'Kotlin',
      knowledge: 'PROFICIENT',
    });

    expect(prisma.course.findFirst).toHaveBeenCalledWith({
      where: { language: 'Kotlin', level: 'advanced' },
      orderBy: { id: 'asc' },
    });
    expect(enrolmentOf(prisma)).toMatchObject({
      courseId: 32,
      courseLevel: 'advanced',
      active: true,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates the course when the database has none, so sign-up still works', async () => {
    const { prisma, tx, repository } = makeRepository(null);

    await signUp(repository, {
      programmingLanguage: 'Kotlin',
      knowledge: 'NOVICE',
    });

    expect(tx.course.create).toHaveBeenCalledWith({
      data: {
        name: 'Kotlin - Beginner',
        language: 'Kotlin',
        level: 'beginner',
      },
    });
    expect(enrolmentOf(prisma)).toMatchObject({
      courseId: 40,
      courseLevel: 'beginner',
    });
  });

  it('uses the course another sign-up created in the meantime', async () => {
    const { prisma, tx, repository } = makeRepository(null);
    tx.course.findFirst.mockResolvedValue({ id: 41, level: 'beginner' });

    await signUp(repository, { programmingLanguage: 'Kotlin' });

    // It waited for the other one before looking again.
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.course.create).not.toHaveBeenCalled();
    expect(enrolmentOf(prisma)).toMatchObject({ courseId: 41 });
  });
});

describe('UserPostgresRepository and sessions', () => {
  const stored = {
    id: 1,
    email: 'ana@example.com',
    password: 'hash',
    tokenVersion: 2,
    keptSessionId: 'a-session',
  };
  const makeRepository = () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(stored),
        findUnique: jest.fn().mockResolvedValue(stored),
        findMany: jest.fn().mockResolvedValue([{ ...stored, userCourse: [] }]),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn().mockResolvedValue(stored),
      },
      passwordReset: { deleteMany: jest.fn(() => 'resets deleted') },
      emailChange: { updateMany: jest.fn(() => 'codes ended') },
      $transaction: jest.fn(async (steps: unknown[]) => Promise.all(steps)),
    };
    return { prisma, repository: new UserPostgresRepository(prisma as any) };
  };
  const sessionFields = ['password', 'tokenVersion', 'keptSessionId'];
  const withoutSessionFields = (user: object) =>
    sessionFields.forEach((field) => expect(user).not.toHaveProperty(field));

  it('ends every session when an admin edit sets a new password', async () => {
    const { prisma, repository } = makeRepository();

    await repository.updateUser(1, { name: 'Ana', password: 'new-hash' });

    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      name: 'Ana',
      password: 'new-hash',
      tokenVersion: { increment: 1 },
      socialLogins: { deleteMany: {} },
      keptSessionId: null,
    });
  });

  it('leaves the sessions alone when an edit has no password', async () => {
    const { prisma, repository } = makeRepository();

    // The service sends back the user it read, changed.
    await repository.updateUser(1, {
      name: 'Ana',
      tokenVersion: 0,
      keptSessionId: null,
    } as any);

    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ name: 'Ana' });
  });

  // What went to the old address must stop working with it.
  it('ends the reset links and the email codes when an admin edit changes the email', async () => {
    const { prisma, repository } = makeRepository();

    const user = await repository.updateUser(1, { email: 'nova@example.com' });

    expect(prisma.passwordReset.deleteMany).toHaveBeenCalledWith({
      where: { userId: 1, usedAt: null },
    });
    expect(prisma.emailChange.updateMany).toHaveBeenCalledWith({
      where: { userId: 1, usedAt: null, endedAt: null },
      data: { endedAt: expect.any(Date) },
    });
    // One transaction: the email never changes without them.
    expect(prisma.$transaction.mock.calls[0][0]).toHaveLength(3);
    withoutSessionFields(user);
  });

  it('leaves them alone when an admin edit keeps the email', async () => {
    const { prisma, repository } = makeRepository();

    await repository.updateUser(1, { name: 'Ana', email: stored.email });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.passwordReset.deleteMany).not.toHaveBeenCalled();
    expect(prisma.emailChange.updateMany).not.toHaveBeenCalled();
  });

  it('never returns the password or the session fields', async () => {
    const { repository } = makeRepository();
    const ordering = { orderBy: OrderByUser.CreatedAt, order: OrderUser.Desc };

    withoutSessionFields(await repository.getById(1));
    withoutSessionFields(await repository.getByUsername('ana'));
    withoutSessionFields(await repository.updateUser(1, { name: 'Ana' }));
    const page = await repository.getPaginatedUsers(
      { page: 1, take: 10 },
      ordering,
    );
    withoutSessionFields(page.data[0]);
  });

  it('reads what a refresh needs, by id', async () => {
    const { prisma, repository } = makeRepository();

    await repository.getSessionAccount(1);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      select: {
        id: true,
        role: true,
        tokenVersion: true,
        keptSessionId: true,
        createdAt: true,
        profile: { select: { id: true } },
      },
    });
  });
});
