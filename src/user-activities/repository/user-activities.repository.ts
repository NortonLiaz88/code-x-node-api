import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';

@Injectable()
export class UserActivitiesRepository {
  constructor(private readonly prismaService: PrismaClientService) {}

  /** Saves an answer. Only a right one finishes the lesson. */
  public async saveUserActivity(
    correct: boolean,
    userId: number,
    activityId: number,
  ) {
    // The student's enrolment, not the course: many students share a course.
    const userCourse = await this.prismaService.userCourse.findFirst({
      where: { userId, active: true },
      orderBy: { id: 'asc' },
      select: { id: true },
    });

    if (!userCourse) {
      throw new NotFoundException('No active course found for this user');
    }

    return await this.prismaService.userActivity.create({
      data: {
        userCourseId: userCourse.id,
        activityId,
        finished: correct,
        correct,
      },
    });
  }

  /** Whether the student already answered this lesson right. */
  public async hasFinished(userId: number, activityId: number) {
    const answer = await this.prismaService.userActivity.findFirst({
      where: { activityId, correct: true, userCourse: { userId } },
      select: { id: true },
    });
    return answer !== null;
  }
}
