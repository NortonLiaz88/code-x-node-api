import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { AdminLessonAnswersController } from './lesson-answers.controller';
import { LessonAnswersService } from './lesson-answers.service';
import {
  ANSWER_STORE,
  LESSON_SOURCE,
  MongoLessonSource,
  PrismaAnswerStore,
} from './lesson-answers.store';

@Module({
  imports: [PrismaModule],
  controllers: [AdminLessonAnswersController],
  providers: [
    { provide: ANSWER_STORE, useClass: PrismaAnswerStore },
    { provide: LESSON_SOURCE, useClass: MongoLessonSource },
    {
      provide: LessonAnswersService,
      inject: [ANSWER_STORE, LESSON_SOURCE],
      useFactory: (store, source) => new LessonAnswersService(store, source),
    },
  ],
})
export class LessonAnswersModule {}
