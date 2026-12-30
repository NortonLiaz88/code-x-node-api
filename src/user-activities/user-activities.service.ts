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
   * its reward; wrong answers and lessons done again earn nothing. Any answer
   * makes today a study day.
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

    // One answer at a time: of two right answers sent at the same moment,
    // the second must find the lesson already finished.
    return await this.progressService.oneAnswerAtATime(userId, async (tx) => {
      const earnsReward =
        correct &&
        !(await this.userActivitiesRepository.hasFinished(
          userId,
          activity.id,
          tx,
        ));

      const userActivity = await this.userActivitiesRepository.saveUserActivity(
        correct,
        userId,
        activity.id,
        tx,
      );
      const progress = await this.progressService.recordAnswer(
        tx,
        userId,
        earnsReward,
      );

      return { ...userActivity, correctAnswer: lesson.answer, progress };
    });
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
