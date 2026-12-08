import { Injectable } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { ReportReason } from './dto/report-answer.dto';

export type NewTutorReport = {
  chatId: number;
  reason: ReportReason;
  answer: string;
  question: string | null;
};

export type TutorReportRow = {
  id: number;
  reason: string;
  answer: string;
  question: string | null;
  createdAt: Date;
  // The conversation, to read the rest of it if needed.
  referenceId: string | null;
};

export interface TutorReportStore {
  // The id of the student's conversation, or null when it is not theirs.
  chatOf(profileId: number, referenceId: string): Promise<number | null>;
  add(report: NewTutorReport): Promise<void>;
  // Newest first.
  list(): Promise<TutorReportRow[]>;
  // False when there was no such report.
  remove(id: number): Promise<boolean>;
}

export const TUTOR_REPORT_STORE = Symbol('TUTOR_REPORT_STORE');

@Injectable()
export class PrismaTutorReportStore implements TutorReportStore {
  constructor(private readonly prisma: PrismaClientService) {}

  async chatOf(profileId: number, referenceId: string) {
    const chat = await this.prisma.chat.findFirst({
      where: { profileId, referenceId },
      select: { id: true },
    });
    return chat?.id ?? null;
  }

  async add(report: NewTutorReport) {
    await this.prisma.tutorReport.create({ data: report });
  }

  async list() {
    const rows = await this.prisma.tutorReport.findMany({
      orderBy: { id: 'desc' },
      include: { chat: { select: { referenceId: true } } },
    });
    return rows.map(({ chat, chatId: _, ...row }) => ({
      ...row,
      referenceId: chat.referenceId,
    }));
  }

  async remove(id: number) {
    const result = await this.prisma.tutorReport.deleteMany({ where: { id } });
    return result.count === 1;
  }
}
