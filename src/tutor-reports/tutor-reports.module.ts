import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import {
  AdminTutorReportsController,
  TutorReportsController,
} from './tutor-reports.controller';
import { TutorReportsService } from './tutor-reports.service';
import {
  PrismaTutorReportStore,
  TUTOR_REPORT_STORE,
} from './tutor-reports.store';

@Module({
  imports: [PrismaModule],
  controllers: [TutorReportsController, AdminTutorReportsController],
  providers: [
    { provide: TUTOR_REPORT_STORE, useClass: PrismaTutorReportStore },
    {
      provide: TutorReportsService,
      inject: [TUTOR_REPORT_STORE],
      useFactory: (store) => new TutorReportsService(store),
    },
  ],
})
export class TutorReportsModule {}
