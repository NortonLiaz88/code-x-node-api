import { TutorMetricsRepository } from './tutor-metrics.repository';

const since = new Date('2027-03-09T03:00:00Z');
const question = {
  profileId: 4,
  chatId: 7,
  streamed: true,
  dailyLimit: 100,
  since,
};

const makeRepository = (askedToday = 0) => {
  const steps: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray, ...values: any[]) => {
      steps.push(`${sql.join('?').trim()} [${values}]`);
    }),
    tutorMetric: {
      count: jest.fn(async () => {
        steps.push('count');
        return askedToday;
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
      update: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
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

  it("counts the student's questions of the day that were or are being answered", async () => {
    const { repository, tx } = makeRepository();

    await repository.begin(question);

    expect(tx.tutorMetric.count).toHaveBeenCalledWith({
      where: {
        chat: { profileId: 4 },
        createdAt: { gte: since },
        outcome: { in: ['answered', 'asking'] },
      },
    });
  });

  it('saves nothing at the limit', async () => {
    const { repository, tx } = makeRepository(100);

    await expect(repository.begin(question)).resolves.toBeNull();

    expect(tx.tutorMetric.create).not.toHaveBeenCalled();
  });

  it("counts and saves in one transaction, with the student's row locked first", async () => {
    const { repository, prisma, steps } = makeRepository();

    await repository.begin(question);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([
      'SELECT "id" FROM "Profile" WHERE "id" = ? FOR NO KEY UPDATE [4]',
      'count',
      'create',
    ]);
  });

  it('neither locks nor counts when there is no limit', async () => {
    const { repository, steps } = makeRepository(5000);

    await expect(
      repository.begin({ ...question, dailyLimit: 0 }),
    ).resolves.toEqual({ id: 31, left: null });

    expect(steps).toEqual(['create']);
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
    });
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
