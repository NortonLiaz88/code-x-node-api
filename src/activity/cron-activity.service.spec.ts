import { Language } from '@prisma/client';
import { CronActivityService } from './cron-activity.service';

type Row = {
  id: number;
  name: string;
  referenceId: string;
  position: number | null;
  topic: string | null;
  published?: boolean;
  status?: string;
  courseId: number;
};

const lesson = (id: string, extra: object = {}) => ({
  _id: { toString: () => id },
  template_name: 'multiple_choice',
  question: `Lesson ${id}`,
  level: 'beginner',
  ...extra,
});

// Python holds the given lessons, as multiple choice; every other collection
// is empty. Postgres has one course: Python beginner, with the id 5.
const makeSut = (lessons: object[], rows: Row[] = []) => {
  const find = (collection: string, type: string) => ({
    toArray: async () =>
      collection === 'python' && type === 'multiple_choice' ? lessons : [],
  });
  const connection = {
    collection: (name: string) => ({
      find: ({ template_name }) => find(name, template_name),
    }),
  };
  const prisma = {
    course: {
      findFirst: jest.fn(async ({ where }) =>
        where.language === Language.Python && where.level === 'beginner'
          ? { id: 5, name: 'Python - Beginner' }
          : null,
      ),
    },
    activity: {
      findUnique: async ({ where }) =>
        rows.find((row) => row.referenceId === where.referenceId) ?? null,
      create: jest.fn(async ({ data: { course, ...data } }) => {
        if (data.name === 'breaks') {
          throw new Error('value too long');
        }
        rows.push({
          id: rows.length + 1,
          courseId: course.connect.id,
          ...data,
        });
      }),
      update: jest.fn(async ({ where, data }) => {
        Object.assign(
          rows.find((row) => row.referenceId === where.referenceId),
          data,
        );
      }),
    },
  };
  const sut = new CronActivityService(connection as any, prisma as any);
  jest.spyOn(sut['logger'], 'log').mockImplementation();
  const warn = jest.spyOn(sut['logger'], 'warn').mockImplementation();
  const error = jest.spyOn(sut['logger'], 'error').mockImplementation();
  return { sut, prisma, rows, connection, warn, error };
};

// What the migration gives the rows that were there before it.
const IN_PATH = { published: true, status: 'draft' };

const saved = (rows: Row[]) =>
  rows.map(({ referenceId, position }) => [referenceId, position]);

describe('CronActivityService.syncActivitiesWithMongo', () => {
  it("copies a new lesson into its course, with the document's position", async () => {
    const { sut, rows } = makeSut([
      lesson('a', { position: 2 }),
      lesson('b'),
      lesson('c', { position: 'first' }),
    ]);

    await sut.syncActivitiesWithMongo();

    expect(saved(rows)).toEqual([
      ['a', 2],
      ['b', null],
      ['c', null],
    ]);
    expect(rows[0]).toMatchObject({ courseId: 5, name: 'Lesson a' });
  });

  it('copies explanations and code ordering lessons with their own kind', async () => {
    const { sut, rows, connection } = makeSut([]);
    const found = {
      explanation: [lesson('e', { position: 1, topic: 'Recursion' })],
      code_organization: [lesson('o', { position: 2 })],
    };
    connection.collection = (name: string) => ({
      find: ({ template_name }) => ({
        toArray: async () =>
          name === 'python' ? (found[template_name] ?? []) : [],
      }),
    });

    await sut.syncActivitiesWithMongo();

    expect(
      rows.map((row) => [row.referenceId, row['type'], row.position]),
    ).toEqual([
      ['o', 'code_organization', 2],
      ['e', 'explanation', 1],
    ]);
    expect(rows[1]).toMatchObject({ name: 'Lesson e', topic: 'Recursion' });
  });

  it('follows the document when its position changes or goes away', async () => {
    const row = (referenceId: string, position: number | null) =>
      ({ ...IN_PATH, referenceId, position, topic: null }) as Row;
    const { sut, prisma, rows } = makeSut(
      [lesson('a', { position: 3 }), lesson('b'), lesson('c', { position: 1 })],
      [row('a', 1), row('b', 2), row('c', 1)],
    );

    await sut.syncActivitiesWithMongo();

    expect(saved(rows)).toEqual([
      ['a', 3],
      ['b', null],
      ['c', 1],
    ]);
    // The lesson that didn't change is not written again.
    expect(prisma.activity.update).toHaveBeenCalledTimes(2);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it('takes a lesson out of the path, and back, as its document says', async () => {
    const document = lesson('a', { position: 1, status: 'official' });
    const { sut, prisma, rows } = makeSut([document, lesson('b')]);
    const marks = () =>
      rows.map(({ published, status }) => [published, status]);

    await sut.syncActivitiesWithMongo();
    expect(marks()).toEqual([
      [true, 'official'],
      [true, 'draft'],
    ]);

    Object.assign(document, { published: false, status: 'draft' });
    await sut.syncActivitiesWithMongo();
    expect(marks()[0]).toEqual([false, 'draft']);

    Object.assign(document, { published: true });
    await sut.syncActivitiesWithMongo();
    await sut.syncActivitiesWithMongo();
    expect(marks()[0]).toEqual([true, 'draft']);
    // The row is the one of the first sync: nothing was created again.
    expect(prisma.activity.create).toHaveBeenCalledTimes(2);
    expect(prisma.activity.update).toHaveBeenCalledTimes(2);
  });

  it('follows the topic of the document, also for lessons copied before', async () => {
    const before = {
      ...IN_PATH,
      referenceId: 'a',
      position: 1,
      topic: null,
    } as Row;
    const { sut, prisma, rows } = makeSut(
      [
        lesson('a', { position: 1, topic: 'Recursion' }),
        lesson('b', { topic: 'Functions and Methods' }),
      ],
      [before],
    );

    await sut.syncActivitiesWithMongo();
    await sut.syncActivitiesWithMongo();

    expect(rows.map(({ topic }) => topic)).toEqual([
      'Recursion',
      'Functions and Methods',
    ]);
    // Once: the second sync finds nothing to change.
    expect(prisma.activity.update).toHaveBeenCalledTimes(1);
  });

  it('goes on after a lesson that cannot be saved', async () => {
    const { sut, rows, warn, error } = makeSut([
      lesson('no-question', { question: undefined }),
      lesson('bad', { question: 'breaks' }),
      { template_name: 'multiple_choice', question: 'No id' },
      lesson('no-course', { level: 'advanced' }),
      lesson('good'),
    ]);

    await sut.syncActivitiesWithMongo();

    expect(saved(rows)).toEqual([['good', null]]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('goes on after a collection that cannot be read', async () => {
    const { sut, rows, connection, error } = makeSut([lesson('good')]);
    const collection = connection.collection;
    connection.collection = (name: string) => {
      if (name === 'java') {
        throw new Error('MongoDB is away');
      }
      return collection(name);
    };

    await expect(sut.onModuleInit()).resolves.toBeUndefined();

    expect(saved(rows)).toEqual([['good', null]]);
    // Java's four kinds of lesson.
    expect(error).toHaveBeenCalledTimes(4);
  });
});
