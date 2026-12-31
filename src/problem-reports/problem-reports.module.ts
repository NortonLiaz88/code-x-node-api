import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { makeMailer } from 'src/password-reset/mailer';
import {
  AdminProblemReportsController,
  ProblemReportsController,
} from './problem-reports.controller';
import { ProblemReportsService } from './problem-reports.service';
import {
  MongoReportedLessonSource,
  PrismaProblemReportStore,
  PROBLEM_REPORT_STORE,
  REPORTED_LESSON_SOURCE,
} from './problem-reports.store';

const PROBLEM_REPORT_MAILER = Symbol('PROBLEM_REPORT_MAILER');

@Module({
  imports: [PrismaModule],
  controllers: [ProblemReportsController, AdminProblemReportsController],
  providers: [
    { provide: PROBLEM_REPORT_STORE, useClass: PrismaProblemReportStore },
    { provide: REPORTED_LESSON_SOURCE, useClass: MongoReportedLessonSource },
    { provide: PROBLEM_REPORT_MAILER, useFactory: () => makeMailer() },
    {
      provide: ProblemReportsService,
      inject: [
        PROBLEM_REPORT_STORE,
        REPORTED_LESSON_SOURCE,
        PROBLEM_REPORT_MAILER,
      ],
      useFactory: (store, lessons, mailer) =>
        new ProblemReportsService(store, lessons, mailer),
    },
  ],
})
export class ProblemReportsModule {}
