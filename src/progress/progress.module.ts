import { Module } from '@nestjs/common';
import { ProgressService } from './progress.service';
import { ProgressController } from './progress.controller';
import { ActivityModule } from 'src/activity/activity.module';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { ProgressRepository } from './repository/progress.repository';

@Module({
  controllers: [ProgressController],
  providers: [ProgressService, ProgressRepository],
  exports: [ProgressService],
  // CoursesModule imports this one, for the per-student lock.
  imports: [ActivityModule, PrismaModule],
})
export class ProgressModule {}
