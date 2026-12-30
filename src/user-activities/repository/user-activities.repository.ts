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
    // The student's enrolment, not the course: many students share a course.
    const userCourse = await db.userCourse.findFirst({
      where: { userId, active: true },
      orderBy: { id: 'asc' },
      select: { id: true },
    });

    if (!userCourse) {
      throw new NotFoundException('No active course found for this user');
    }

    return await db.userActivity.create({
      data: {
        userCourseId: userCourse.id,
        activityId,
        finished: correct,
        correct,
      },
    });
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
}
