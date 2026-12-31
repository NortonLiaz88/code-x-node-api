import { ActivityType } from '@prisma/client';
import { GradedLesson, OTHER_CHOICE, choiceOf } from './grading';

/** The lesson's record id and version, as they were when it was answered. */
export type LessonVersion = {
  recordId: string | null;
  recordVersion: number | null;
};

/** What is kept of an answer besides whether it was right. */
export type Sent = LessonVersion & { choice: string };

const NO_VERSION: LessonVersion = { recordId: null, recordVersion: null };

// As the column takes it, and as the ids are written: 'py-V2-1'.
const RECORD_ID = /^[\w.:-]{1,64}$/;
const LAST_VERSION = 1_000_000;

/**
 * Which version of which lesson a document is. A document without a record,
 * or with one that can't be read, has neither: its answers are saved, and
 * stay out of the totals.
 */
export const versionOf = (lesson: GradedLesson): LessonVersion => {
  try {
    const { id, version } = lesson.record ?? {};
    const known =
      typeof id === 'string' &&
      RECORD_ID.test(id) &&
      Number.isInteger(version) &&
      (version as number) >= 1 &&
      (version as number) <= LAST_VERSION;
    return known
      ? { recordId: id as string, recordVersion: version as number }
      : NO_VERSION;
  } catch {
    return NO_VERSION;
  }
};

/**
 * What to keep of an answer: which option it was, never its text, and the
 * version of the lesson. It never throws: an answer must be graded and saved
 * whatever the lesson document looks like.
 */
export const whatWasSent = (
  type: ActivityType,
  response: string,
  lesson: GradedLesson,
): Sent => {
  const version = versionOf(lesson);
  try {
    return { ...version, choice: choiceOf(type, response, lesson) };
  } catch {
    return { ...version, choice: OTHER_CHOICE };
  }
};
