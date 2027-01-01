import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UserModule } from './main/usecases/user/user.module';
import { AuthModule } from './main/usecases/auth/auth.module';
import { ChatModule } from './main/usecases/chat/chat.module';
import { CoursesModule } from './courses/courses.module';
import { ActivityModule } from './activity/activity.module';
import { MongooseModule } from '@nestjs/mongoose';
import { ProfileModule } from './profile/profile.module';
import { ConfigModule } from '@nestjs/config';
import { FileModule } from './files/files.module';
import { UserActivitiesModule } from './user-activities/user-activities.module';
import { ProgressModule } from './progress/progress.module';
import { PurchasesModule } from './purchases/purchases.module';
import { PasswordResetModule } from './password-reset/password-reset.module';
import { SocialLoginModule } from './social-login/social-login.module';
import { EmailChangeModule } from './email-change/email-change.module';
import { PrivacyModule } from './privacy/privacy.module';
import { HealthModule } from './health/health.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { TutorReportsModule } from './tutor-reports/tutor-reports.module';
import { ProblemReportsModule } from './problem-reports/problem-reports.module';
import { LessonAnswersModule } from './lesson-answers/lesson-answers.module';
import { RequestLoggerMiddleware } from './infra/http/security/request-logger.middleware';
import {
  RATE_LIMIT_MESSAGE,
  THROTTLERS,
} from './infra/http/security/rate-limits';
import {
  TUTOR_SESSIONS_CONNECTION,
  tutorSessionsDbName,
} from './infra/mongodb/chat/model';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: THROTTLERS,
      errorMessage: RATE_LIMIT_MESSAGE,
    }),
    // Lesson templates.
    MongooseModule.forRoot(process.env.MONGO_URL, {
      dbName: 'db',
    }),
    // Tutor chat sessions, shared with code-x-ai.
    MongooseModule.forRoot(process.env.MONGO_URL, {
      connectionName: TUTOR_SESSIONS_CONNECTION,
      dbName: tutorSessionsDbName(),
    }),
    UserModule,
    AuthModule,
    ChatModule,
    CoursesModule,
    ActivityModule,
    ProfileModule,
    FileModule,
    UserActivitiesModule,
    ProgressModule,
    PurchasesModule,
    PasswordResetModule,
    EmailChangeModule,
    SocialLoginModule,
    PrivacyModule,
    HealthModule,
    WaitlistModule,
    TutorReportsModule,
    ProblemReportsModule,
    LessonAnswersModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
