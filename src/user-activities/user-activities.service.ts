import { Injectable } from '@nestjs/common';
import { RegistertUserActivityDto } from './dto/update-user-activity.dto';
import { UserActivitiesRepository } from './repository/user-activities.repository';
import { ActivityService } from 'src/activity/activity.service';
import { ProgressService } from 'src/progress/progress.service';
import { isRightAnswer } from './grading';

@Injectable()
export class UserActivitiesService {
  constructor(
    private readonly activitiesService: ActivityService,
    private readonly userActivitiesRepository: UserActivitiesRepository,
    private readonly progressService: ProgressService,
  ) {}

  /**
   * Grades an answer and saves it. The first right answer to a lesson earns
   * its reward; wrong answers and lessons done again earn nothing.
   */
  public async create(
    userId: number,
    createUserActivityDto: RegistertUserActivityDto,
  ) {
    const { courseName, activityId, response } = createUserActivityDto;

    const activity = await this.activitiesService.getActivity(activityId);
    const lesson = await this.activitiesService.getActivityByCourse(
      courseName,
      activityId,
    );

    const correct = isRightAnswer(activity.type, response, lesson.answer);
    const earnsReward =
      correct &&
      !(await this.userActivitiesRepository.hasFinished(userId, activity.id));

    const userActivity = await this.userActivitiesRepository.saveUserActivity(
      correct,
      userId,
      activity.id,
    );
    const progress = earnsReward
      ? await this.progressService.update(userId)
      : await this.progressService.withoutReward(userId);

    return { ...userActivity, correctAnswer: lesson.answer, progress };
  }

  findAll() {
    return `This action returns all userActivities`;
  }

  findOne(id: number) {
    return `This action returns a #${id} userActivity`;
  }

  remove(id: number) {
    return `This action removes a #${id} userActivity`;
  }
}
