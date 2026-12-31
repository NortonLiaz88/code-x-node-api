import {
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { mailErrorCode } from 'src/mail/mail-error';
import { supportEmail } from 'src/mail/support';
import { Mailer } from 'src/password-reset/mailer';
import { startOfStudyDay } from 'src/progress/study-day';
import { ProblemReportDto } from './dto/problem-report.dto';
import { problemReportMail } from './problem-report-mail';
import {
  ProblemReportRow,
  ProblemReportStore,
  ReportedLesson,
  ReportedLessonSource,
} from './problem-reports.store';

/** Reports a student can send in a day (the date in America/Sao_Paulo). */
export const DAILY_PROBLEM_REPORTS = 10;
/**
 * Emails about reports in a day, from all the students together. Sign-up
 * checks no email, so many accounts can report many times, and the mail
 * server's own daily limit is shared with codes and password links.
 */
export const DAILY_REPORT_EMAILS = 30;
export const PAGE_SIZE = 20;

export const PROBLEM_REPORT_DAILY_LIMIT = 'PROBLEM_REPORT_DAILY_LIMIT';
export const PROBLEM_REPORT_DAILY_LIMIT_MESSAGE = `Você já enviou ${DAILY_PROBLEM_REPORTS} relatos hoje. Amanhã você pode enviar de novo.`;

export class ProblemReportDailyLimitDto {
  @ApiProperty({ example: 429 })
  statusCode: number;

  @ApiProperty({ example: PROBLEM_REPORT_DAILY_LIMIT })
  error: string;

  @ApiProperty({ example: PROBLEM_REPORT_DAILY_LIMIT_MESSAGE })
  message: string;
}

export class ProblemReportSentDto {
  @ApiProperty({ description: 'The number of the report', example: 12 })
  id: number;
}

const dailyLimitReached = () =>
  new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: PROBLEM_REPORT_DAILY_LIMIT,
      message: PROBLEM_REPORT_DAILY_LIMIT_MESSAGE,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

export class ProblemReportsService {
  private readonly logger = new Logger('ProblemReports');
  // In memory, as the rate limits are: rows can't count this, since the
  // reports of a deleted account go with it.
  private emailed = { day: 0, count: 0 };

  constructor(
    private readonly store: ProblemReportStore,
    private readonly lessons: ReportedLessonSource,
    private readonly mailer: Mailer,
    private readonly now: () => Date = () => new Date(),
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  /**
   * Saves the report and answers with its number. The email about it is
   * sent after that, and is not waited for: the report is in the table
   * whatever happens to the email.
   */
  async report(
    userId: number,
    data: ProblemReportDto,
  ): Promise<{ id: number }> {
    const today = startOfStudyDay(this.now());
    if ((await this.store.countSince(userId, today)) >= DAILY_PROBLEM_REPORTS) {
      throw dailyLimitReached();
    }
    const lesson = await this.lessonOf(data.lessonId);
    const saved = await this.store.add({
      userId,
      kind: data.kind,
      text: data.text?.trim() || null,
      screen: data.screen,
      lessonReferenceId: lesson?.referenceId ?? null,
      lessonRecordId: lesson?.recordId ?? null,
      // The version the student saw, when the app said it.
      lessonVersion: lesson?.recordId
        ? (data.lessonVersion ?? lesson.recordVersion)
        : null,
      appVersion: data.appVersion ?? null,
      androidVersion: data.androidVersion ?? null,
      deviceModel: data.deviceModel ?? null,
    });
    void this.notify(saved);
    return { id: saved.id };
  }

  /**
   * Emails the report to SUPPORT_EMAIL, up to DAILY_REPORT_EMAILS in a day;
   * the last one of the day says that it is the last. Never throws.
   */
  async notify(report: ProblemReportRow): Promise<void> {
    const day = startOfStudyDay(this.now()).getTime();
    if (this.emailed.day !== day) this.emailed = { day, count: 0 };
    if (this.emailed.count >= DAILY_REPORT_EMAILS) {
      this.logger.warn(
        `Problem report #${report.id} is saved, and not emailed: ${DAILY_REPORT_EMAILS} went today`,
      );
      return;
    }
    this.emailed.count += 1;
    const last = this.emailed.count === DAILY_REPORT_EMAILS;
    try {
      await this.mailer.send(
        problemReportMail(supportEmail(this.env), report, last),
      );
    } catch (err) {
      // Without the error's text: it can quote the email, and so the student.
      this.logger.error(
        `Problem report #${report.id} is saved, and its email was not sent: ${mailErrorCode(err)}`,
      );
    }
  }

  // A lesson that can't be found, or read, is left out: the report goes on.
  private async lessonOf(id?: string): Promise<ReportedLesson | null> {
    if (!id) return null;
    try {
      return await this.lessons.lesson(id);
    } catch {
      this.logger.warn('Could not read the lesson of a problem report');
      return null;
    }
  }

  /** One page for an admin, from page 1: open ones first, newest first. */
  async list(page: number) {
    const current = Number.isInteger(page) && page >= 1 ? page : 1;
    const { total, rows } = await this.store.page(
      (current - 1) * PAGE_SIZE,
      PAGE_SIZE,
    );
    return {
      page: current,
      pageSize: PAGE_SIZE,
      total,
      pages: Math.ceil(total / PAGE_SIZE),
      reports: rows,
    };
  }

  async resolve(id: number, resolved: boolean): Promise<ProblemReportRow> {
    const row = await this.store.resolve(id, resolved ? this.now() : null);
    if (!row) {
      throw new NotFoundException('No such report');
    }
    return row;
  }
}
