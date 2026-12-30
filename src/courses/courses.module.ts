import { Module } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { CoursesRepository } from './repository/course.repository';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { ProgressModule } from 'src/progress/progress.module';

@Module({
  imports: [PrismaModule, ProgressModule],
  controllers: [CoursesController],
  providers: [CoursesService, CoursesRepository],
  exports: [CoursesService, CoursesRepository],
})
export class CoursesModule {}
