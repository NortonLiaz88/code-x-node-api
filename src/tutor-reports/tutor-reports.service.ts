import { NotFoundException } from '@nestjs/common';
import { ReportAnswerDto } from './dto/report-answer.dto';
import { TutorReportStore } from './tutor-reports.store';

export class TutorReportsService {
  constructor(private readonly store: TutorReportStore) {}

  /** Saves the report; 404 when the conversation is not the student's. */
  async report(
    profileId: number,
    referenceId: string,
    data: ReportAnswerDto,
  ): Promise<void> {
    const chatId = await this.store.chatOf(profileId, referenceId);
    if (chatId === null) {
      throw new NotFoundException('Not one of your conversations');
    }
    await this.store.add({
      chatId,
      reason: data.reason,
      answer: data.answer,
      question: data.question?.trim() || null,
    });
  }

  list() {
    return this.store.list();
  }

  async remove(id: number): Promise<void> {
    if (!(await this.store.remove(id))) {
      throw new NotFoundException();
    }
  }
}
