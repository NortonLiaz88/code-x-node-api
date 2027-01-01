import { Controller, Get, Body, Put } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { CurrentSession } from 'src/main/usecases/auth/roles.guard';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ChooseCourseDto, CourseSummaryDto } from './dto/course-response.dto';

@ApiBearerAuth()
@ApiTags('courses')
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get('active')
  async findActiveUserCourses(@CurrentUser() user: any) {
    return this.coursesService.findActiveUserCourses(user.payload.id);
  }

  @CurrentSession()
  @Put('active')
  @ApiOperation({ summary: "Change the student's course" })
  @ApiResponse({ status: 200, description: 'As GET /courses/active' })
  @ApiResponse({ status: 400, description: 'Unknown language or level' })
  @ApiResponse({ status: 404, description: 'That course does not exist' })
  async chooseCourse(
    @CurrentUser() user: any,
    @Body() choice: ChooseCourseDto,
  ) {
    return this.coursesService.chooseCourse(user.payload.id, choice);
  }

  @Get()
  @ApiOperation({ summary: "Every course, with the student's progress in it" })
  @ApiResponse({ status: 200, type: [CourseSummaryDto] })
  async findAll(@CurrentUser() user: any): Promise<CourseSummaryDto[]> {
    return this.coursesService.findAll(user.payload.id);
  }
}
