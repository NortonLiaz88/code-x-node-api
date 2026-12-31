import { Injectable } from '@nestjs/common';
import { NewProgress, ProgressSummary, StudyDays } from './dto/progress.dto';
import {
  Db,
  ProgressRepository,
  markStudyDay,
} from './repository/progress.repository';
import { daysInARow, daysInMonthOf, studyDayOf } from './study-day';

/** What the first right answer to a lesson earns. */
export const LESSON_REWARD = { diamonds: 10, experience: 20 };

const countDays = (days: string[], now: Date): StudyDays => {
  const today = studyDayOf(now);
  return {
    studyDaysThisMonth: daysInMonthOf(days, today),
    studyDaysTotal: days.length,
    consecutiveDays: daysInARow(days, today),
  };
};

@Injectable()
export class ProgressService {
  constructor(private readonly progressRepository: ProgressRepository) {}

  /** Handles a student's answers one at a time, each in its own transaction. */
  public async oneAnswerAtATime<T>(
    userId: number,
    work: (tx: Db) => Promise<T>,
  ): Promise<T> {
    return await this.progressRepository.oneAtATime(userId, work);
  }

  /**
   * After an answer, right or wrong: today counts as a study day, once. The
   * reward is added only when the answer earned it.
   */
  public async recordAnswer(
    tx: Db,
    userId: number,
    earnsReward: boolean,
    now = new Date(),
  ): Promise<NewProgress> {
    const profileId = await this.progressRepository.profileIdOf(userId, tx);
    await markStudyDay(tx, profileId, now);
    return await this.progressAfter(tx, profileId, earnsReward, now);
  }

  /** Admin only: adds one lesson reward. It isn't a day of study. */
  public async update(userId: number): Promise<NewProgress> {
    return await this.oneAnswerAtATime(userId, async (tx) => {
      const profileId = await this.progressRepository.profileIdOf(userId, tx);
      return await this.progressAfter(tx, profileId, true, new Date());
    });
  }

  private async progressAfter(
    tx: Db,
    profileId: number,
    earnsReward: boolean,
    now: Date,
  ): Promise<NewProgress> {
    if (earnsReward) {
      await this.progressRepository.addReward(profileId, LESSON_REWARD, tx);
    }
    const days = await this.progressRepository.studyDays(profileId, tx);
    return {
      accumulatedDiamonds: earnsReward ? LESSON_REWARD.diamonds : 0,
      accumulatedExpirience: earnsReward ? LESSON_REWARD.experience : 0,
      accumulatedTime: null,
      ...countDays(days, now),
    };
  }

  /** The statistics of GET /profile/me. */
  public async summary(
    userId: number,
    profileId: number,
    now = new Date(),
  ): Promise<ProgressSummary> {
    const progress = await this.progressRepository.findOrCreate(profileId);
    const days = await this.progressRepository.studyDays(profileId);
    const counted = await this.progressRepository.countActivity(
      userId,
      profileId,
    );
    return {
      id: progress.id,
      profileId,
      accumulatedDiamonds: progress.accumulatedDiamonds,
      accumulatedExpirience: progress.accumulatedExpirience,
      ...counted,
      accumulatedTime: null,
      ...countDays(days, now),
    };
  }

  public async findOne(userId: number) {
    return await this.progressRepository.findUserProgress(userId);
  }

  public async getActivityMonthCalendar(
    userId: number,
    month: number,
    year = +studyDayOf(new Date()).slice(0, 4),
  ) {
    const calendar = await this.progressRepository.getActivityMonthCalendar(
      userId,
      month,
      year,
    );
    const timeSlot = await this.progressRepository.getTimeSlot(userId);
    return {
      calendar: calendar,
      ...timeSlot,
    };
  }

  create(_createProgressDto: any) {
    return 'This action adds a new progress';
  }

  findAll() {
    return `This action returns all progress`;
  }

  remove(id: number) {
    return `This action removes a #${id} progress`;
  }
}
