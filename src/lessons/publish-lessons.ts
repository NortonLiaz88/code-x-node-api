import { CourseLevel, Language, Prisma, PrismaClient } from '@prisma/client';
import { findOrCreateCourse } from '../courses/course-for';
import { Lesson } from './lesson';
import { isOfficial } from './lesson-record';

/** Which lessons students get: PUBLISH_LESSONS. */
export const PUBLISH_MODES = ['official', 'drafts'] as const;
export type PublishMode = (typeof PUBLISH_MODES)[number];

/**
 * Reads PUBLISH_LESSONS. Nothing set means only official lessons. A value
 * that isn't known stops whoever asked: guessing could put drafts in front
 * of students.
 */
export const publishModeOf = (value: string | undefined): PublishMode => {
  const mode = value?.trim() || 'official';
  if (!(PUBLISH_MODES as readonly string[]).includes(mode)) {
    throw new Error(
      `PUBLISH_LESSONS is "${value}". Use "official" (only lessons that are official) or "drafts" (every lesson that isn't withdrawn).`,
    );
  }
  return mode as PublishMode;
};

/** Whether students get this lesson: drafts go only to the closed test. */
export const isPublishedIn = (mode: PublishMode, { record }: Lesson) =>
  mode === 'drafts' ? record.status !== 'withdrawn' : isOfficial(record);

/** A lesson document in MongoDB, as much of it as publishing reads. */
export type StoredLesson = {
  _id: { toString(): string };
  template_name?: unknown;
  question?: unknown;
  published?: unknown;
  record?: { id?: unknown };
  [field: string]: unknown;
};

/** The few things publishing asks of a lesson collection. */
export type LessonCollection = {
  find(filter: object): { toArray(): Promise<StoredLesson[]> };
  insertOne(document: object): Promise<{ insertedId: StoredLesson['_id'] }>;
  replaceOne(filter: { _id: unknown }, document: object): Promise<unknown>;
  updateOne(filter: { _id: unknown }, update: object): Promise<unknown>;
};

export type Published = {
  published: number;
  added: number;
  updated: number;
  withdrawn: number;
};

/**
 * What students may get of a lesson. Of the record, only what finds the
 * lesson again and its version stay: the mistakes tell which option is
 * right. `status` says whether to show it as a draft.
 */
const documentOf = (lesson: Lesson, position: number) => {
  const { record, ...content } = lesson;
  return {
    ...content,
    position,
    status: isOfficial(record) ? ('official' as const) : ('draft' as const),
    published: true,
    record: { id: record.id, version: record.version },
  };
};

const withoutId = ({ _id, ...fields }: StoredLesson) => fields;

// The same fields with the same values, in whichever order MongoDB gives
// the fields back.
const inFieldOrder = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(inFieldOrder);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, inFieldOrder(value[key])]),
    );
  }
  return value;
};
const sameContent = (stored: object, written: object) =>
  JSON.stringify(inFieldOrder(stored)) ===
  JSON.stringify(inFieldOrder(written));

/**
 * Makes one lesson collection hold the lessons of `lessons` that `mode`
 * publishes, in that order. A lesson is found by its record's id, or, when
 * it was written before records existed, by its kind and question. Its
 * document keeps its _id when the content changes, because students' answers
 * point to it. A lesson that is no longer published stays where it is,
 * marked as not published, and comes back the same way. Documents that
 * didn't come from here have no review: they leave the path where only
 * official lessons go, for good, and are left alone in the closed test.
 *
 * Returns the documents that changed, for their rows in Postgres.
 */
export const publishToCollection = async (
  collection: LessonCollection,
  lessons: Lesson[],
  mode: PublishMode,
) => {
  const stored = await collection.find({}).toArray();
  const taken = new Set<StoredLesson>();
  const find = (lesson: Lesson) => {
    const found =
      stored.find((doc) => doc.record?.id === lesson.record.id) ??
      stored.find(
        (doc) =>
          !doc.record?.id &&
          !taken.has(doc) &&
          doc.template_name === lesson.template_name &&
          doc.question === lesson.question,
      );
    if (found) {
      taken.add(found);
    }
    return found;
  };

  const count: Published = { published: 0, added: 0, updated: 0, withdrawn: 0 };
  const places: Place[] = [];
  const withdraw = async (doc: StoredLesson, record?: object) => {
    if (doc.published !== false) {
      await collection.updateOne(
        { _id: doc._id },
        // Its content stays as it was, so a record it already has stays too.
        {
          $set: {
            published: false,
            ...(record && !doc.record?.id ? { record } : {}),
          },
        },
      );
      count.withdrawn++;
    }
    places.push({ referenceId: doc._id.toString(), published: false });
  };

  for (const [index, lesson] of lessons.entries()) {
    const found = find(lesson);
    const document = documentOf(lesson, index + 1);
    const place = {
      position: document.position,
      topic: document.topic,
      status: document.status,
    };
    if (!isPublishedIn(mode, lesson)) {
      if (found) {
        await withdraw(found, document.record);
      }
    } else if (!found) {
      const { insertedId } = await collection.insertOne({ ...document });
      count.added++;
      count.published++;
      places.push({
        referenceId: insertedId.toString(),
        published: true,
        ...place,
      });
    } else {
      if (!sameContent(withoutId(found), document)) {
        await collection.replaceOne({ _id: found._id }, document);
        count.updated++;
      }
      count.published++;
      places.push({
        referenceId: found._id.toString(),
        published: true,
        ...place,
      });
    }
  }
  // Lessons published once and since taken out of the file, and, where only
  // official lessons go, the ones that were never in it.
  for (const doc of stored) {
    if (!taken.has(doc) && (doc.record?.id || mode === 'official')) {
      await withdraw(doc);
    }
  }
  return { count, places };
};

/** What the row of a lesson in Postgres follows its document in. */
export type Place = {
  referenceId: string;
  published: boolean;
  position?: number;
  topic?: string;
  status?: 'draft' | 'official';
};

type Db = Prisma.TransactionClient;

/**
 * The API copies these at its next lesson sync. A lesson it already copied
 * gets them here too, so the path is right at once.
 */
export const followInPostgres = async (db: Db, places: Place[]) => {
  for (const { referenceId, ...place } of places) {
    await db.activity.updateMany({ where: { referenceId }, data: place });
  }
};

/**
 * Sign-up finds the student's course by language and level, so every pair
 * needs one. Returns how many courses there are afterwards.
 */
export const ensureCourses = async (prisma: PrismaClient) => {
  for (const level of Object.values(CourseLevel)) {
    for (const language of Object.values(Language)) {
      await findOrCreateCourse(prisma, language, level);
    }
  }
  return await prisma.course.count();
};

// Any fixed number, different from the one that creates courses.
const PUBLISHING_LOCK = 650004;

// One collection per language, named as the lesson sync names them.
const LESSON_COLLECTIONS = Object.values(Language).map((language) =>
  language.toLowerCase(),
);

/**
 * Publishes the lessons of every language, also of one that has none here:
 * its collection may hold documents that nobody reviewed. Two API
 * instances that start together wait for each other, so a new lesson is
 * written once.
 */
export const publishLessons = async (
  prisma: PrismaClient,
  collectionOf: (name: string) => LessonCollection,
  lessons: Record<string, Lesson[]>,
  mode: PublishMode,
): Promise<Published> =>
  await prisma.$transaction(
    async (tx: Db) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PUBLISHING_LOCK})`;
      const total: Published = {
        published: 0,
        added: 0,
        updated: 0,
        withdrawn: 0,
      };
      for (const name of LESSON_COLLECTIONS) {
        const { count, places } = await publishToCollection(
          collectionOf(name),
          lessons[name] ?? [],
          mode,
        );
        await followInPostgres(tx, places);
        for (const key of Object.keys(total)) {
          total[key] += count[key];
        }
      }
      return total;
    },
    // Longer than Prisma's 5 seconds: the second instance waits in here.
    { maxWait: 60_000, timeout: 120_000 },
  );
