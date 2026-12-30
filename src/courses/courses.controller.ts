import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Put,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ChooseCourseDto, CourseSummaryDto } from './dto/course-response.dto';
import { Roles } from 'src/main/usecases/auth/roles.guard';

@ApiBearerAuth()
@ApiTags('courses')
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get('active')
  async findActiveUserCourses(@CurrentUser() user: any) {
    return this.coursesService.findActiveUserCourses(user.payload.id);
  }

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

  @Roles('ADMIN')
  @Post()
  create(@Body() createCourseDto: CreateCourseDto) {
    return this.coursesService.create(createCourseDto);
  }

  @Get()
  @ApiOperation({ summary: "Every course, with the student's progress in it" })
  @ApiResponse({ status: 200, type: [CourseSummaryDto] })
  async findAll(@CurrentUser() user: any): Promise<CourseSummaryDto[]> {
    return this.coursesService.findAll(user.payload.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.coursesService.findOne(+id);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body() updateCourseDto: UpdateCourseDto) {
    return this.coursesService.update(+id, updateCourseDto);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.coursesService.remove(+id);
  }
}
