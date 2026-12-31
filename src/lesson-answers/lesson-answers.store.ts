import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Language } from '@prisma/client';
import { Connection } from 'mongoose';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { versionOf } from 'src/user-activities/what-was-sent';

/** What the totals read of a saved answer, or of an answer that was shown. */
export type SavedAnswer = {
  // Only to count each student once. It never leaves the service.
  student: number;
  recordId: string;
  version: number;
  // Null in a row that says the answer was shown.
  choice: string | null;
  attempt: number | null;
  correct: boolean;
  revealed: boolean;
};

export interface AnswerStore {
  // Every answer, and every answer shown, of a lesson with a record, in
  // the order they were saved.
  answers(): Promise<SavedAnswer[]>;
}

export const ANSWER_STORE = Symbol('ANSWER_STORE');

@Injectable()
export class PrismaAnswerStore implements AnswerStore {
  constructor(private readonly prisma: PrismaClientService) {}

  async answers(): Promise<SavedAnswer[]> {
    const rows = await this.prisma.userActivity.findMany({
      where: { recordId: { not: null }, recordVersion: { not: null } },
      select: {
        recordId: true,
        recordVersion: true,
        choice: true,
        attempt: true,
        correct: true,
        revealed: true,
        userCourse: { select: { userId: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ userCourse, recordVersion, ...row }) => ({
      ...row,
      version: recordVersion,
      student: userCourse.userId,
    }));
  }
}

/** A lesson as it is published now, as much as the totals show of it. */
export type CurrentLesson = {
  recordId: string;
  version: number;
  course: string;
  type: string;
  question: string;
  // False for a lesson that was taken out of the path.
  published: boolean;
  // The keys of its wrong options: also the ones nobody chose are listed.
  options: string[];
};

export interface LessonSource {
  // Every lesson with a record, in the order of its course's path.
  lessons(): Promise<CurrentLesson[]>;
}

export const LESSON_SOURCE = Symbol('LESSON_SOURCE');

/** What a lesson document says of itself, or null when it has no record. */
export const currentLessonOf = (
  course: string,
  document: Record<string, unknown>,
): CurrentLesson | null => {
  const { recordId, recordVersion } = versionOf(document);
  if (recordId === null || document.template_name === 'explanation') {
    return null;
  }
  return {
    recordId,
    version: recordVersion,
    course,
    type: String(document.template_name),
    question: typeof document.question === 'string' ? document.question : '',
    published: document.published !== false,
    // A lesson has one explanation for each wrong option or position.
    options: Object.keys(document.explanations ?? {}),
  };
};

@Injectable()
export class MongoLessonSource implements LessonSource {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async lessons(): Promise<CurrentLesson[]> {
    const lessons: CurrentLesson[] = [];
    // One collection per language, named as the lesson sync names them.
    for (const language of Object.values(Language)) {
      const course = language.toLowerCase();
      const documents = await this.connection
        .collection(course)
        .find({ 'record.id': { $exists: true } })
        .sort({ position: 1, _id: 1 })
        .toArray();
      for (const document of documents) {
        const lesson = currentLessonOf(course, document);
        if (lesson) {
          lessons.push(lesson);
        }
      }
    }
    return lessons;
  }
}
