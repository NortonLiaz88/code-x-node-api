import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import {
  CodeOrganization,
  CodeOrganizationDocument,
  MultipleChoiceExercise,
  MultipleChoiceExerciseDocument,
  CodeCompletionExercise,
  CodeCompletionExerciseDocument,
} from './entities/activity.entitie';
import { Language } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { isPublished, statusOf } from './lesson-document';
import { GradedLesson } from 'src/user-activities/grading';
import { versionOf } from 'src/user-activities/what-was-sent';

// One collection per language, named as the lesson sync names them.
const LESSON_COLLECTIONS = new Set(
  Object.values(Language).map((language) => language.toLowerCase()),
);

@Injectable()
export class ActivityService {
  constructor(
    @InjectModel(CodeOrganization.name)
    private readonly codeOrgModel: Model<CodeOrganizationDocument>,
    @InjectModel(MultipleChoiceExercise.name)
    private readonly multipleChoiceModel: Model<MultipleChoiceExerciseDocument>,
    @InjectModel(CodeCompletionExercise.name)
    private readonly codeCompletionModel: Model<CodeCompletionExerciseDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly prisma: PrismaClientService,
  ) {}

  /** The whole lesson, answer included: for grading, never for the student. */
  public async getActivityByCourse(course: string, id: string) {
    const collection = course.toLowerCase();
    // The course name picks the collection, so only the lesson ones are read.
    if (!LESSON_COLLECTIONS.has(collection) || !Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Lesson not found');
    }
    const activity = await this.connection
      .collection(collection)
      .findOne({ _id: new Types.ObjectId(id) });
    // A lesson out of the path is closed to who still has its id, too.
    if (!activity || !isPublished(activity)) {
      throw new NotFoundException('Lesson not found');
    }
    return activity;
  }

  /**
   * The lesson as the student gets it, without the answer. The explanations
   * go too: the one option without one is the right one. So do the other
   * right orders of a code ordering lesson, and the record of why the lesson
   * is as it is: its mistakes tell which option is right. So can the error
   * a lesson's program stops with. An explanation to read has no answer to
   * hide. `status` says whether to show it as a draft. Of the record, the
   * id and the version go, which tell nothing of the answer: the app shows
   * them when the student reports a problem with the lesson.
   */
  public async getLesson(course: string, id: string) {
    const lesson = { ...(await this.getActivityByCourse(course, id)) };
    delete lesson.answer;
    delete lesson.other_answers;
    delete lesson.explanations;
    delete lesson.expected_error;
    const version = versionOf(lesson as GradedLesson);
    delete lesson.record;
    return {
      ...lesson,
      status: statusOf(lesson),
      // Neither for a lesson without a whole record.
      ...(version.recordId === null ? {} : version),
    };
  }

  public async getActivity(referenceId: string) {
    const activity = await this.prisma.activity.findUnique({
      where: {
        referenceId,
      },
    });
    // New lessons reach Postgres with the next sync.
    if (!activity?.published) {
      throw new NotFoundException('Lesson not found');
    }
    return activity;
  }
}
