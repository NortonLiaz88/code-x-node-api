import { LessonStatus } from '@prisma/client';

/** What the lesson sync reads from a lesson document in MongoDB. */
export type LessonDocument = {
  _id: { toString(): string };
  question?: unknown;
  level?: unknown;
  // Where the lesson comes in its course's path. Optional.
  position?: unknown;
  // What the lesson is about, in English: "Control Structures". Optional.
  topic?: unknown;
  // False when the lesson was taken out of the path. Optional.
  published?: unknown;
  // 'official', or anything else for a draft. Optional.
  status?: unknown;
};

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;

/** The lesson's place in the path, or null when the document gives none. */
export const positionOf = (lesson: LessonDocument): number | null =>
  Number.isInteger(lesson.position) ? (lesson.position as number) : null;

/** The lesson's title, or null when the document has no usable one. */
export const questionOf = (lesson: LessonDocument) => textOf(lesson.question);

/** The lesson's topic, or null when the document gives none. */
export const topicOf = (lesson: LessonDocument) =>
  textOf(lesson.topic)?.trim() ?? null;

/** Whether the lesson is in the path. Documents from before publishing are. */
export const isPublished = (lesson: LessonDocument) =>
  lesson.published !== false;

/** A lesson is a draft until its document says it is official. */
export const statusOf = (lesson: LessonDocument): LessonStatus =>
  lesson.status === LessonStatus.official
    ? LessonStatus.official
    : LessonStatus.draft;
