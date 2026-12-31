import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { Db } from 'src/progress/repository/progress.repository';
import { LessonVersion, Sent } from '../what-was-sent';

type Lesson = { id: number; courseId: number };

@Injectable()
export class UserActivitiesRepository {
  constructor(private readonly prismaService: PrismaClientService) {}

  /**
   * Saves an answer, with which option it was and which try at this version
   * of the lesson. Only a right one finishes the lesson.
   */
  public async saveUserActivity(
    correct: boolean,
    userId: number,
    { id: activityId, courseId }: Lesson,
    sent: Sent,
    db: Db = this.prismaService,
  ) {
    return await db.userActivity.create({
      data: {
        userCourseId: await this.enrolmentIdOf(userId, courseId, db),
        activityId,
        finished: correct,
        correct,
        ...sent,
        attempt: await this.nextAttempt(userId, activityId, sent, db),
      },
    });
  }

  // Answers saved before versions were kept count as earlier tries at any
  // version, so a student who had already tried never has a "first try"
  // afterwards. A shown answer and a read explanation are not tries.
  private async nextAttempt(
    userId: number,
    activityId: number,
    { recordVersion }: LessonVersion,
    db: Db,
  ): Promise<number> {
    const earlier = await db.userActivity.count({
      where: {
        activityId,
        userCourse: { userId },
        revealed: false,
        ...(recordVersion === null
          ? { recordVersion: null }
          : { OR: [{ recordVersion }, { recordVersion: null }] }),
      },
    });
    return earlier + 1;
  }

  /** Saves that the answer was shown. It finishes the lesson, but isn't an answer. */
  public async saveRevealedAnswer(
    userId: number,
    { id: activityId, courseId }: Lesson,
    version: LessonVersion,
    db: Db = this.prismaService,
  ) {
    return await db.userActivity.create({
      data: {
        userCourseId: await this.enrolmentIdOf(userId, courseId, db),
        activityId,
        finished: true,
        correct: false,
        revealed: true,
        ...version,
      },
    });
  }

  /**
   * Saves that the student read an explanation. It finishes the lesson, but
   * isn't an answer: an explanation has nothing to get right.
   */
  public async saveRead(
    userId: number,
    { id: activityId, courseId }: Lesson,
    db: Db = this.prismaService,
  ) {
    return await db.userActivity.create({
      data: {
        userCourseId: await this.enrolmentIdOf(userId, courseId, db),
        activityId,
        finished: true,
        correct: false,
      },
    });
  }

  /** Whether the student already read this explanation. */
  public async wasRead(
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    // An explanation can't be answered, so any row of it says it was read.
    const read = await db.userActivity.findFirst({
      where: { activityId, userCourse: { userId } },
      select: { id: true },
    });
    return read !== null;
  }

  // The student's enrolment, not the course: many students share a course.
  // It is the one in the lesson's course, so an answer that arrives just
  // after the student changed course still goes with the course it is for.
  private async enrolmentIdOf(
    userId: number,
    courseId: number,
    db: Db,
  ): Promise<number> {
    const userCourse =
      (await db.userCourse.findFirst({
        where: { userId, courseId },
        orderBy: [{ active: 'desc' }, { id: 'asc' }],
        select: { id: true },
      })) ??
      (await db.userCourse.findFirst({
        where: { userId, active: true },
        orderBy: { id: 'asc' },
        select: { id: true },
      }));

    if (!userCourse) {
      throw new NotFoundException('No active course found for this user');
    }
    return userCourse.id;
  }

  /** Whether the student already answered this lesson right. */
  public async hasFinished(
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    const answer = await db.userActivity.findFirst({
      where: { activityId, correct: true, userCourse: { userId } },
      select: { id: true },
    });
    return answer !== null;
  }

  /** Whether the student was ever shown this lesson's answer. */
  public async wasRevealed(
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    const shown = await db.userActivity.findFirst({
      where: { activityId, revealed: true, userCourse: { userId } },
      select: { id: true },
    });
    return shown !== null;
  }

  /**
   * Where the student stands in a lesson: the wrong answers since they last
   * got it right or saw the answer, and whether that last time was the answer
   * being shown.
   */
  public async attempts(
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    const ownRows = { activityId, userCourse: { userId } };
    const last = await db.userActivity.findFirst({
      where: { ...ownRows, OR: [{ correct: true }, { revealed: true }] },
      orderBy: { id: 'desc' },
      select: { id: true, revealed: true },
    });
    const wrongAnswers = await db.userActivity.count({
      where: {
        ...ownRows,
        correct: false,
        revealed: false,
        ...(last ? { id: { gt: last.id } } : {}),
      },
    });
    return { wrongAnswers, answerShown: last?.revealed === true };
  }
}
