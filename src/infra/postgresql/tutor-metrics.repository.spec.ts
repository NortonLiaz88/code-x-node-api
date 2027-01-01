import { TutorMetricsRepository } from './tutor-metrics.repository';

const since = new Date('2027-03-09T03:00:00Z');
const question = {
  profileId: 4,
  chatId: 7,
  streamed: true,
  dailyLimit: 100,
  totalLimit: 1000,
  since,
};

const makeRepository = (
  askedToday = 0,
  triedToday = askedToday,
  { inProgress = 0, totalIsFull = false } = {},
) => {
  const steps: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray, ...values: any[]) => {
      steps.push(`${sql.join('?').trim()} [${values}]`);
    }),
    $executeRaw: jest.fn(
      async (sql: TemplateStringsArray, ...values: any[]) => {
        steps.push(`total [${values}]`);
        return totalIsFull ? 0 : 1;
      },
    ),
    tutorMetric: {
      count: jest.fn(async ({ where }: any) => {
        if (where.outcome === 'asking') {
          steps.push('count in progress');
          return inProgress;
        }
        steps.push('count');
        return where.outcome.in ? askedToday : triedToday;
      }),
      create: jest.fn(async () => {
        steps.push('create');
        return { id: 31 };
      }),
    },
  };
  const prisma = {
    $transaction: jest.fn((work: (tx: unknown) => unknown) => work(tx)),
    tutorMetric: {
      // 23:30 on 9 March in São Paulo.
      update: jest
        .fn()
        .mockResolvedValue({ createdAt: new Date('2027-03-10T02:30:00Z') }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    tutorDay: { updateMany: jest.fn() },
    chat: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const repository = new TutorMetricsRepository(prisma as any);
  return { repository, prisma, tx, steps };
};

describe('TutorMetricsRepository.begin', () => {
  it('saves the question as being asked and returns its id', async () => {
    const { repository, tx } = makeRepository(99);

    await expect(repository.begin(question)).resolves.toEqual({
      id: 31,
      left: 0,
    });

    expect(tx.tutorMetric.create).toHaveBeenCalledWith({
      data: { chatId: 7, outcome: 'asking', latencyMs: 0, streamed: true },
      select: { id: true },
    });
  });

  it("counts the student's questions of the day the tutor worked on", async () => {
    const { repository, tx } = makeRepository();

    await repository.begin(question);

    expect(tx.tutorMetric.count).toHaveBeenCalledWith({
      where: {
        chat: { profileId: 4 },
        createdAt: { gte: since },
        outcome: { in: ['answered', 'left', 'asking'] },
      },
    });
  });

  it('lets a student try again after failures, up to twice the limit in all', async () => {
    const { repository, tx } = makeRepository(3, 199);

    await expect(repository.begin(question)).resolves.toEqual({
      id: 31,
      left: 96,
    });
    // Whatever never reached the tutor cost nothing, and doesn't count.
    expect(tx.tutorMetric.count).toHaveBeenCalledWith({
      where: {
        chat: { profileId: 4 },
        createdAt: { gte: since },
        outcome: { not: 'unreachable' },
      },
    });

    const full = makeRepository(3, 200);
    await expect(full.repository.begin(question)).resolves.toBe('day');
    expect(full.tx.tutorMetric.create).not.toHaveBeenCalled();
  });

  it('saves nothing at the limit', async () => {
    const { repository, tx } = makeRepository(100);

    await expect(repository.begin(question)).resolves.toBe('day');

    expect(tx.tutorMetric.create).not.toHaveBeenCalled();
  });

  it("counts and saves in one transaction, with the student's row locked first", async () => {
    const { repository, prisma, steps } = makeRepository();

    await repository.begin(question);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([
      'SELECT "id" FROM "Profile" WHERE "id" = ? FOR NO KEY UPDATE [4]',
      'count',
      'count',
      'count in progress',
      'total [2027-03-09,1000]',
      'create',
    ]);
  });

  it('refuses a fourth question while three are being answered', async () => {
    const two = makeRepository(3, 3, { inProgress: 2 });
    await expect(two.repository.begin(question)).resolves.toMatchObject({
      id: 31,
    });

    const three = makeRepository(3, 3, { inProgress: 3 });
    await expect(three.repository.begin(question)).resolves.toBe('at-once');
    expect(three.steps).not.toContain('create');
    expect(three.tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('sees only the questions of the last 3 minutes as in progress', async () => {
    jest.useFakeTimers({ now: new Date('2027-03-09T12:03:00Z') });
    const { repository, tx } = makeRepository();

    await repository.begin(question).finally(() => jest.useRealTimers());

    expect(tx.tutorMetric.count).toHaveBeenLastCalledWith({
      where: {
        chat: { profileId: 4 },
        outcome: 'asking',
        createdAt: { gte: new Date('2027-03-09T12:00:00Z') },
      },
    });
  });

  it("saves nothing when everyone together asked the day's total", async () => {
    const { repository, steps } = makeRepository(0, 0, { totalIsFull: true });

    await expect(repository.begin(question)).resolves.toBe('total');

    expect(steps).not.toContain('create');
  });

  it("doesn't count the day's questions when there is no limit", async () => {
    const { repository, steps } = makeRepository(5000);

    await expect(
      repository.begin({ ...question, dailyLimit: 0, totalLimit: 0 }),
    ).resolves.toEqual({ id: 31, left: null });

    expect(steps).toEqual([
      'SELECT "id" FROM "Profile" WHERE "id" = ? FOR NO KEY UPDATE [4]',
      'count in progress',
      'create',
    ]);
  });
});

describe('TutorMetricsRepository', () => {
  it('writes how a question ended on its row', async () => {
    const { repository, prisma } = makeRepository();
    const ended = { outcome: 'answered' as const, latencyMs: 900 };

    await repository.finish(31, ended);

    expect(prisma.tutorMetric.update).toHaveBeenCalledWith({
      where: { id: 31 },
      data: ended,
      select: { createdAt: true },
    });
    expect(prisma.tutorDay.updateMany).not.toHaveBeenCalled();
  });

  it("takes a question that never reached the tutor off its day's total", async () => {
    const { repository, prisma } = makeRepository();

    await repository.finish(31, { outcome: 'unreachable', latencyMs: 20 });

    expect(prisma.tutorDay.updateMany).toHaveBeenCalledWith({
      where: { day: new Date('2027-03-09T00:00:00Z'), questions: { gt: 0 } },
      data: { questions: { decrement: 1 } },
    });
  });

  it('takes a forgotten question off the total once', async () => {
    const { repository, prisma } = makeRepository();

    await repository.discard(31);
    prisma.tutorMetric.deleteMany.mockResolvedValue({ count: 0 });
    await repository.discard(31);

    expect(prisma.tutorDay.updateMany).toHaveBeenCalledTimes(1);
  });

  it('forgets only a question that has not ended', async () => {
    const { repository, prisma } = makeRepository();

    await repository.discard(31);

    expect(prisma.tutorMetric.deleteMany).toHaveBeenCalledWith({
      where: { id: 31, outcome: 'asking' },
    });
  });

  it('leaves questions still being asked out of the admin metrics', async () => {
    const { repository, prisma } = makeRepository();
    const from = new Date('2027-03-09T03:00:00Z');
    const to = new Date('2027-03-10T03:00:00Z');

    await repository.metricsBetween(from, to);
    await repository.conversationsStartedBetween(from, to);

    expect(prisma.tutorMetric.findMany.mock.calls[0][0].where).toEqual({
      createdAt: { gte: from, lt: to },
      outcome: { not: 'asking' },
    });
    expect(
      prisma.chat.findMany.mock.calls[0][0].select.tutorMetrics.where,
    ).toEqual({ outcome: { not: 'asking' } });
  });
});
