import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/main/usecases/auth/roles.guard';
import { LessonAnswersService } from './lesson-answers.service';

@ApiBearerAuth()
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/lesson-answers')
export class AdminLessonAnswersController {
  constructor(private readonly lessonAnswers: LessonAnswersService) {}

  @Get()
  @ApiOperation({
    summary: 'What students answered in each lesson and version, as totals',
    description:
      'Never one student. A version that fewer than `minimumStudents` students answered comes with `tooFew: true` and no numbers.',
  })
  totals() {
    return this.lessonAnswers.totals();
  }
}
