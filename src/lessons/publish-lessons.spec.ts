import { execFileSync, spawnSync } from 'child_process';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { Lesson, LessonRecord } from './lesson';
import { isOfficial } from './lesson-record';
import {
  LessonCollection,
  StoredLesson,
  ensureCourses,
  isPublishedIn,
  publishLessons,
  publishModeOf,
  publishToCollection,
} from './publish-lessons';

// A lesson collection in memory. Documents come back as copies, as from
// MongoDB, and every call gives way first, so two publishers interleave.
const makeCollection = (documents: StoredLesson[] = []) => {
  let nextId = documents.length + 1;
  const giveWay = () => new Promise((resolve) => setImmediate(resolve));
  const at = (id: unknown) =>
    documents.findIndex((document) => document._id === id);
  const collection: LessonCollection = {
    find: () => ({
      toArray: async () => {
        await giveWay();
        return documents.map((document) => structuredClone(document));
      },
    }),
    insertOne: async (document) => {
      await giveWay();
      const _id = `id-${nextId++}`;
      documents.push({ _id, ...structuredClone(document) });
      return { insertedId: _id };
    },
    replaceOne: async ({ _id }, document) => {
      await giveWay();
      documents[at(_id)] = { _id: _id as string, ...structuredClone(document) };
    },
    updateOne: async ({ _id }, update: { $set: object }) => {
      await giveWay();
      Object.assign(documents[at(_id)], structuredClone(update.$set));
    },
  };
  return { collection, documents };
};

const APPROVED: Partial<LessonRecord> = {
  mistakes: { b: 'usp:P_V5', c: 'teacher:Ana Souza', d: 'teacher:Ana Souza' },
  reviews: [
    {
      role: 'teacher',
      name: 'Ana Souza',
      date: '2027-02-01',
      version: 1,
      approved: true,
    },
    {
      role: 'accessibility',
      name: 'Bruno Lima',
      date: '2027-02-03',
      version: 1,
      approved: true,
    },
  ],
  trial: { date: '2027-02-10', note: 'Três estudantes.' },
  status: 'official',
};

// Three of the seeded lessons, short enough to read in a failure, at the
// version that APPROVED is about.
const [first, second, third] = lessonTemplates.python
  .filter((lesson) => lesson.template_name === 'multiple_choice' && lesson.code)
  .map((lesson) => ({ ...lesson, record: { ...lesson.record, version: 1 } }));
const official = (lesson: Lesson): Lesson => ({
  ...lesson,
  record: { ...lesson.record, ...APPROVED },
});
const withStatus = (
  lesson: Lesson,
  status: LessonRecord['status'],
): Lesson => ({
  ...lesson,
  record: { ...lesson.record, status },
});
const withoutRecord = ({ record: _record, ...content }: Lesson) => content;
const questions = (documents: StoredLesson[]) =>
  documents.filter((d) => d.published !== false).map((d) => d.question);

describe('publishModeOf', () => {
  it('publishes only official lessons unless told otherwise', () => {
    expect(publishModeOf(undefined)).toBe('official');
    expect(publishModeOf('')).toBe('official');
    expect(publishModeOf('official')).toBe('official');
    expect(publishModeOf(' drafts ')).toBe('drafts');
  });

  it('stops at a value it does not know, and says which ones it knows', () => {
    for (const value of ['draft', 'all', 'true', 'Official']) {
      expect(() => publishModeOf(value)).toThrow(
        `PUBLISH_LESSONS is "${value}". Use "official"`,
      );
    }
  });
});

describe('isPublishedIn', () => {
  it('gives students only lessons that are official by the rule', () => {
    expect(isPublishedIn('official', first)).toBe(false);
    expect(isPublishedIn('official', official(first))).toBe(true);
    expect(isPublishedIn('official', withStatus(first, 'reviewed'))).toBe(
      false,
    );
    // The status alone, without the approvals, publishes nothing.
    expect(isPublishedIn('official', withStatus(first, 'official'))).toBe(
      false,
    );
    expect(
      isPublishedIn('official', withStatus(official(first), 'withdrawn')),
    ).toBe(false);
  });

  it('gives the closed test every lesson that is not withdrawn', () => {
    expect(isPublishedIn('drafts', first)).toBe(true);
    expect(isPublishedIn('drafts', withStatus(first, 'reviewed'))).toBe(true);
    expect(isPublishedIn('drafts', official(first))).toBe(true);
    expect(isPublishedIn('drafts', withStatus(first, 'withdrawn'))).toBe(false);
  });
});

describe('publishToCollection', () => {
  it('writes nothing to production while no lesson is official', async () => {
    const { collection, documents } = makeCollection();

    const { count, places } = await publishToCollection(
      collection,
      lessonTemplates.python,
      'official',
    );

    expect(documents).toEqual([]);
    expect(places).toEqual([]);
    expect(count).toEqual({ published: 0, added: 0, updated: 0, withdrawn: 0 });
  });

  it('writes the official lessons only, in the order of the file', async () => {
    const { collection, documents } = makeCollection();

    const { count, places } = await publishToCollection(
      collection,
      [first, official(second), official(third)],
      'official',
    );

    expect(questions(documents)).toEqual([second.question, third.question]);
    expect(documents.map((d) => [d.position, d.status])).toEqual([
      [2, 'official'],
      [3, 'official'],
    ]);
    expect(count).toMatchObject({ published: 2, added: 2 });
    expect(places).toEqual([
      {
        referenceId: 'id-1',
        published: true,
        position: 2,
        topic: second.topic,
        status: 'official',
      },
      {
        referenceId: 'id-2',
        published: true,
        position: 3,
        topic: third.topic,
        status: 'official',
      },
    ]);
  });

  it('writes every seeded lesson for the closed test, as a draft', async () => {
    const { collection, documents } = makeCollection();

    const { count } = await publishToCollection(
      collection,
      lessonTemplates.python,
      'drafts',
    );

    expect(questions(documents)).toEqual(
      lessonTemplates.python.map(({ question }) => question),
    );
    expect(count.added).toBe(lessonTemplates.python.length);
    for (const [index, document] of documents.entries()) {
      const { record, ...content } = lessonTemplates.python[index];
      expect(document).toEqual({
        _id: `id-${index + 1}`,
        ...content,
        position: index + 1,
        published: true,
        status: isOfficial(record) ? 'official' : 'draft',
        record: { id: record.id, version: record.version },
      });
    }
  });

  it('keeps the record to itself: the mistakes tell which option is right', async () => {
    const { collection, documents } = makeCollection();

    await publishToCollection(collection, lessonTemplates.python, 'drafts');

    const written = JSON.stringify(documents);
    for (const word of ['mistakes', 'unconfirmed', 'progmiscon', 'reviews']) {
      expect(written).not.toContain(word);
    }
  });

  it('changes nothing when run again', async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, lessonTemplates.python, 'drafts');
    const before = structuredClone(documents);

    const { count } = await publishToCollection(
      collection,
      lessonTemplates.python,
      'drafts',
    );

    expect(documents).toEqual(before);
    expect(count).toEqual({
      published: lessonTemplates.python.length,
      added: 0,
      updated: 0,
      withdrawn: 0,
    });
  });

  it("brings a teacher's correction to the same document", async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, [first, second], 'drafts');
    const corrected = {
      ...second,
      question: 'A pergunta, corrigida.',
      record: { ...second.record, version: 2 },
    };

    const { count } = await publishToCollection(
      collection,
      [first, corrected],
      'drafts',
    );

    expect(documents).toHaveLength(2);
    expect(documents[1]).toMatchObject({
      _id: 'id-2',
      question: 'A pergunta, corrigida.',
      record: { id: second.record.id, version: 2 },
    });
    expect(count).toMatchObject({ published: 2, added: 0, updated: 1 });
  });

  it('drops a field the lesson no longer has', async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, [second], 'drafts');
    expect(documents[0]).toHaveProperty('code');
    const withoutCode = (({ code: _code, ...rest }) => rest)(
      second as Lesson & { code: string },
    );

    await publishToCollection(collection, [withoutCode as Lesson], 'drafts');

    expect(documents[0]).not.toHaveProperty('code');
    expect(documents[0]._id).toBe('id-1');
  });

  it('finds a lesson seeded before records existed by its kind and question', async () => {
    const content = withoutRecord(first);
    const { collection, documents } = makeCollection([
      { _id: 'old-1', ...content, position: 7 },
      // The same question in another kind of lesson is another lesson.
      { _id: 'old-2', ...content, template_name: 'code_completion_exercise' },
    ]);

    const { count, places } = await publishToCollection(
      collection,
      [first],
      'drafts',
    );

    expect(documents).toHaveLength(2);
    expect(documents[0]).toMatchObject({
      _id: 'old-1',
      position: 1,
      status: 'draft',
      published: true,
      record: { id: first.record.id },
    });
    expect(documents[1]).not.toHaveProperty('record');
    expect(count).toMatchObject({ added: 0, updated: 1 });
    expect(places.map(({ referenceId }) => referenceId)).toEqual(['old-1']);
  });

  it('writes one of two old copies again, and never a third', async () => {
    const content = withoutRecord(first);
    const { collection, documents } = makeCollection([
      { _id: 'old-1', ...content },
      { _id: 'old-2', ...content },
    ]);

    await publishToCollection(collection, [first], 'drafts');
    await publishToCollection(collection, [first], 'drafts');

    expect(documents).toHaveLength(2);
    expect(documents[0].record).toEqual({ id: first.record.id, version: 1 });
  });

  it('takes a withdrawn lesson out of the path and keeps its document', async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, [first, second], 'drafts');
    const before = structuredClone(documents[1]);

    const { count, places } = await publishToCollection(
      collection,
      [first, withStatus(second, 'withdrawn')],
      'drafts',
    );

    expect(documents[1]).toEqual({ ...before, published: false });
    expect(questions(documents)).toEqual([first.question]);
    expect(count).toMatchObject({ published: 1, withdrawn: 1 });
    expect(places[1]).toEqual({ referenceId: 'id-2', published: false });
  });

  // An answer to it is saved under the version of the content it has.
  it('keeps the version of a lesson taken out with a new one', async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, [first, second], 'drafts');
    const changed: Lesson = {
      ...second,
      question: 'Uma pergunta nova?',
      record: { ...second.record, status: 'withdrawn', version: 9 },
    };

    await publishToCollection(collection, [first, changed], 'drafts');

    expect(documents[1]).toMatchObject({
      published: false,
      question: second.question,
      record: { id: second.record.id, version: second.record.version },
    });
  });

  it('brings it back, in the same document', async () => {
    const { collection, documents } = makeCollection();
    await publishToCollection(collection, [first, second], 'drafts');
    const withdrawn = [first, withStatus(second, 'withdrawn')];
    await publishToCollection(collection, withdrawn, 'drafts');
    await publishToCollection(collection, withdrawn, 'drafts');

    const { count, places } = await publishToCollection(
      collection,
      [first, second],
      'drafts',
    );

    expect(documents).toHaveLength(2);
    expect(documents[1]).toMatchObject({ _id: 'id-2', published: true });
    expect(count).toMatchObject({ published: 2, added: 0, withdrawn: 0 });
    expect(places[1]).toMatchObject({ referenceId: 'id-2', published: true });
  });

  it('takes the drafts out when a server goes from the closed test to official', async () => {
    const { collection, documents } = makeCollection();
    const lessons = [first, official(second), third];
    await publishToCollection(collection, lessons, 'drafts');

    const { count } = await publishToCollection(
      collection,
      lessons,
      'official',
    );

    expect(documents).toHaveLength(3);
    expect(questions(documents)).toEqual([second.question]);
    expect(count).toMatchObject({ published: 1, withdrawn: 2 });
  });

  it('takes out what was put there in another way: nobody reviewed it', async () => {
    const byHand = {
      _id: 'hand',
      template_name: 'multiple_choice',
      question: 'Feita à mão',
    };
    const { collection, documents } = makeCollection([byHand]);

    const { places } = await publishToCollection(
      collection,
      [official(first)],
      'official',
    );

    expect(questions(documents)).toEqual([first.question]);
    expect(places).toContainEqual({ referenceId: 'hand', published: false });
  });

  it('takes out a lesson that left the file, and leaves alone what is not its own', async () => {
    const byHand = {
      _id: 'hand',
      template_name: 'multiple_choice',
      question: 'Feita à mão',
    };
    const { collection, documents } = makeCollection([structuredClone(byHand)]);
    await publishToCollection(collection, [first, second], 'drafts');

    const { count } = await publishToCollection(collection, [first], 'drafts');

    expect(documents[0]).toEqual(byHand);
    expect(documents[2]).toMatchObject({ _id: 'id-3', published: false });
    expect(count).toMatchObject({ published: 1, withdrawn: 1 });
  });
});

// Postgres, as much as publishing uses: the lock, the lesson rows, courses.
const makePrisma = ({ locks = true } = {}) => {
  const rows: Record<string, unknown>[] = [];
  const courses: { language: string; level: string }[] = [];
  let lastHolder: Promise<void> = Promise.resolve();
  const models = {
    activity: {
      updateMany: async ({ where, data }) => {
        for (const row of rows) {
          if (row.referenceId === where.referenceId) {
            Object.assign(row, data);
          }
        }
      },
    },
    course: {
      count: async () => courses.length,
      findFirst: async ({ where }) =>
        courses.find(
          (c) => c.language === where.language && c.level === where.level,
        ) ?? null,
      create: async ({ data }) => {
        courses.push(data);
        return data;
      },
    },
  };
  const $transaction = jest.fn(async (work: (tx: unknown) => unknown) => {
    let release = () => {};
    const $executeRaw = async () => {
      if (!locks) {
        return;
      }
      const previous = lastHolder;
      lastHolder = new Promise<void>((resolve) => (release = resolve));
      await previous;
    };
    try {
      return await work({ ...models, $executeRaw });
    } finally {
      release();
    }
  });
  return { prisma: { ...models, $transaction } as any, rows, courses };
};

describe('publishLessons', () => {
  const lessons: Record<string, Lesson[]> = {
    python: [first, second],
    kotlin: [third],
  };
  const makeSut = (options?: Parameters<typeof makePrisma>[0]) => {
    const db = makePrisma(options);
    const python = makeCollection();
    const kotlin = makeCollection();
    const java = makeCollection();
    const none = makeCollection();
    const collectionOf = (name: string) =>
      ({ python, kotlin, java })[name]?.collection ?? none.collection;
    const publish = (mode: 'official' | 'drafts' = 'drafts', all = lessons) =>
      publishLessons(db.prisma, collectionOf, all, mode);
    return { publish, python, kotlin, java, ...db };
  };

  it('writes each language to its own collection and counts them together', async () => {
    const { publish, python, kotlin } = makeSut();

    expect(await publish()).toEqual({
      published: 3,
      added: 3,
      updated: 0,
      withdrawn: 0,
    });
    expect(questions(python.documents)).toEqual([
      first.question,
      second.question,
    ]);
    expect(questions(kotlin.documents)).toEqual([third.question]);
  });

  it('also looks at a language that has no lessons here', async () => {
    const { publish, java } = makeSut();
    java.documents.push({ _id: 'hand', question: 'Feita à mão' });

    await publish('official');

    expect(java.documents[0]).toMatchObject({ published: false });
  });

  it('writes a new lesson once when two instances start together', async () => {
    const { publish, python, kotlin } = makeSut();

    const counts = await Promise.all([publish(), publish()]);

    expect(python.documents).toHaveLength(2);
    expect(kotlin.documents).toHaveLength(1);
    expect(counts.map(({ added }) => added)).toEqual([3, 0]);
  });

  // Why the lock is there: the same two starts, without it.
  it('would write it twice without the lock', async () => {
    const { publish, python } = makeSut({ locks: false });

    await Promise.all([publish(), publish()]);

    expect(python.documents).toHaveLength(4);
  });

  it('makes the rows the API already copied follow: out of the path, and back', async () => {
    // One language: the stand-in collections number their documents alike.
    const { publish, rows } = makeSut();
    await publish('drafts', { python: [first, second] });
    rows.push(
      { referenceId: 'id-1', position: 9, published: true, status: 'draft' },
      { referenceId: 'id-2', position: 9, published: true, status: 'draft' },
    );
    const withdrawn = { python: [first, withStatus(second, 'withdrawn')] };

    await publish('drafts', withdrawn);
    expect(rows).toEqual([
      {
        referenceId: 'id-1',
        position: 1,
        topic: first.topic,
        published: true,
        status: 'draft',
      },
      // What it was is kept, for when it comes back.
      { referenceId: 'id-2', position: 9, published: false, status: 'draft' },
    ]);

    await publish('drafts', { python: [first, official(second)] });
    expect(rows[1]).toMatchObject({
      position: 2,
      published: true,
      status: 'official',
    });
  });
});

describe('ensureCourses', () => {
  it('creates the course of every language and level once, and nothing else', async () => {
    const { prisma, courses } = makePrisma();
    courses.push({ language: 'Python', level: 'beginner' });

    expect(await ensureCourses(prisma)).toBe(36);
    expect(await ensureCourses(prisma)).toBe(36);

    expect(courses).toHaveLength(36);
    expect(new Set(courses.map((c) => `${c.language} ${c.level}`)).size).toBe(
      36,
    );
    expect(courses[1]).toMatchObject({ name: 'Java - Beginner' });
  });
});

// The script itself, as the production API runs it before it starts.
describe('prisma/scripts/publish-lessons', () => {
  const run = (env: Record<string, string>) =>
    spawnSync(
      process.execPath,
      [
        '-r',
        'ts-node/register/transpile-only',
        'prisma/scripts/publish-lessons.ts',
      ],
      {
        cwd: `${__dirname}/../..`,
        encoding: 'utf8',
        timeout: 60_000,
        // No database at all: nothing may be reached before the value is read.
        env: {
          PATH: process.env.PATH,
          DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none',
          ...env,
        },
      },
    );

  it('stops the start at a value of PUBLISH_LESSONS it does not know', () => {
    const { status, stderr, stdout } = run({ PUBLISH_LESSONS: 'all' });

    expect(status).toBe(1);
    expect(stderr.trim()).toBe(
      'PUBLISH_LESSONS is "all". Use "official" (only lessons that are official) or "drafts" (every lesson that isn\'t withdrawn).',
    );
    expect(stdout).toBe('');
  });

  it('lets the API start with what it had when publishing fails', () => {
    const { status, stderr } = run({ PUBLISH_LESSONS: 'drafts' });

    expect(status).toBe(0);
    expect(stderr).toMatch(/^Lessons not published: /);
  });

  it('creates no users and no store items', () => {
    const written = execFileSync(
      'cat',
      ['prisma/scripts/publish-lessons.ts', 'src/lessons/publish-lessons.ts'],
      { cwd: `${__dirname}/../..`, encoding: 'utf8' },
    );

    expect(written).not.toMatch(/\.(user|profile|storeItem)\b|bcrypt|seed\./);
  });
});
