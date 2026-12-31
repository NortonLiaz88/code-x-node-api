import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Language } from '@prisma/client';
import { Connection, Types } from 'mongoose';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { GradedLesson } from 'src/user-activities/grading';
import { versionOf } from 'src/user-activities/what-was-sent';
import { ProblemKind, ProblemScreen } from './dto/problem-report.dto';

/** The lesson a report is about, as the lesson store knows it. */
export type ReportedLesson = {
  referenceId: string;
  // Null for a lesson document without a record.
  recordId: string | null;
  recordVersion: number | null;
};

export type NewProblemReport = {
  userId: number;
  kind: ProblemKind;
  text: string | null;
  screen: ProblemScreen;
  lessonReferenceId: string | null;
  lessonRecordId: string | null;
  lessonVersion: number | null;
  appVersion: string | null;
  androidVersion: string | null;
  deviceModel: string | null;
};

export type ProblemReportRow = NewProblemReport & {
  id: number;
  createdAt: Date;
  // Null while nobody marked it as done.
  resolvedAt: Date | null;
};

export type ProblemReportPage = { total: number; rows: ProblemReportRow[] };

export interface ProblemReportStore {
  // How many reports the student sent from that instant on.
  countSince(userId: number, since: Date): Promise<number>;
  add(report: NewProblemReport): Promise<ProblemReportRow>;
  // Open ones first, then the newest first.
  page(skip: number, take: number): Promise<ProblemReportPage>;
  // Null when there is no such report.
  resolve(
    id: number,
    resolvedAt: Date | null,
  ): Promise<ProblemReportRow | null>;
}

export interface ReportedLessonSource {
  // Null when no lesson has that id.
  lesson(referenceId: string): Promise<ReportedLesson | null>;
}

export const PROBLEM_REPORT_STORE = Symbol('PROBLEM_REPORT_STORE');
export const REPORTED_LESSON_SOURCE = Symbol('REPORTED_LESSON_SOURCE');

@Injectable()
export class PrismaProblemReportStore implements ProblemReportStore {
  constructor(private readonly prisma: PrismaClientService) {}

  countSince(userId: number, since: Date) {
    return this.prisma.problemReport.count({
      where: { userId, createdAt: { gte: since } },
    });
  }

  add(report: NewProblemReport) {
    return this.prisma.problemReport.create({
      data: report,
    }) as Promise<ProblemReportRow>;
  }

  async page(skip: number, take: number) {
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.problemReport.count(),
      this.prisma.problemReport.findMany({
        // Rows that are not done have no date, and come first.
        orderBy: [
          { resolvedAt: { sort: 'desc', nulls: 'first' } },
          { id: 'desc' },
        ],
        skip,
        take,
      }),
    ]);
    return { total, rows: rows as ProblemReportRow[] };
  }

  async resolve(id: number, resolvedAt: Date | null) {
    const { count } = await this.prisma.problemReport.updateMany({
      where: { id },
      data: { resolvedAt },
    });
    if (count !== 1) return null;
    return this.prisma.problemReport.findUnique({
      where: { id },
    }) as Promise<ProblemReportRow | null>;
  }
}

@Injectable()
export class MongoReportedLessonSource implements ReportedLessonSource {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async lesson(referenceId: string): Promise<ReportedLesson | null> {
    if (!Types.ObjectId.isValid(referenceId)) return null;
    const _id = new Types.ObjectId(referenceId);
    // One collection per language, named as the lesson sync names them.
    for (const language of Object.values(Language)) {
      const document = await this.connection
        .collection(language.toLowerCase())
        .findOne({ _id }, { projection: { record: 1 } });
      if (document) {
        return {
          referenceId: _id.toHexString(),
          ...versionOf(document as GradedLesson),
        };
      }
    }
    return null;
  }
}
