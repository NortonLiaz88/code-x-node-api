import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { Db } from 'src/progress/repository/progress.repository';

@Injectable()
export class UserActivitiesRepository {
  constructor(private readonly prismaService: PrismaClientService) {}

  /** Saves an answer. Only a right one finishes the lesson. */
  public async saveUserActivity(
    correct: boolean,
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    return await db.userActivity.create({
      data: {
        userCourseId: await this.enrolmentIdOf(userId, db),
        activityId,
        finished: correct,
        correct,
      },
    });
  }

  /** Saves that the answer was shown. It finishes the lesson, but isn't an answer. */
  public async saveRevealedAnswer(
    userId: number,
    activityId: number,
    db: Db = this.prismaService,
  ) {
    return await db.userActivity.create({
      data: {
        userCourseId: await this.enrolmentIdOf(userId, db),
        activityId,
        finished: true,
        correct: false,
        revealed: true,
      },
    });
  }

  // The student's enrolment, not the course: many students share a course.
  private async enrolmentIdOf(userId: number, db: Db): Promise<number> {
    const userCourse = await db.userCourse.findFirst({
      where: { userId, active: true },
      orderBy: { id: 'asc' },
      select: { id: true },
    });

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
