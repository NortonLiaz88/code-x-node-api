import { Injectable } from '@nestjs/common';
import { NewProgress } from './dto/progress.dto';
import { ProgressRepository } from './repository/progress.repository';

@Injectable()
export class ProgressService {
  constructor(private readonly progressRepository: ProgressRepository) {}

  public async update(userId: number) {
    return await this.progressRepository.updateUserProgress(userId);
  }

  /** What an answer that earns nothing adds: zeros, and the days as they are. */
  public async withoutReward(userId: number): Promise<NewProgress> {
    const [progress] = await this.progressRepository.findUserProgress(userId);
    return {
      accumulatedDiamonds: 0,
      accumulatedExpirience: 0,
      accumulatedTime: 0,
      consecutiveDays: progress?.consecutiveDays ?? 0,
    };
  }

  public async findOne(userId: number) {
    return await this.progressRepository.findUserProgress(userId);
  }

  public async getActivityMonthCalendar(userId: number, month: number) {
    const calendar = await this.progressRepository.getActivityMonthCalendar(
      userId,
      month,
    );
    const timeSlot = await this.progressRepository.getTimeSlot(userId);
    console.log('CURRENT RESPONSE', calendar, timeSlot);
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
