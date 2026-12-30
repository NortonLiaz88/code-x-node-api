import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { lessonPath } from './lesson-path';
import { CoursesRepository } from './repository/course.repository';

@Injectable()
export class CoursesService {
  constructor(private readonly courseRepository: CoursesRepository) {}

  public async findActiveUserCourses(userId: number) {
    const course = await this.courseRepository.findActiveUserCourses(userId);
    if (!course) {
      throw new NotFoundException('No active course found for this user');
    }
    const { activties: lessons = [], ...details } = course;
    const answers = await this.courseRepository.findUserActivities(userId);
    return { ...details, activities: lessonPath(lessons, answers) };
  }

  create(_createCourseDto: CreateCourseDto) {
    return 'This action adds a new course';
  }

  findAll() {
    return `This action returns all courses`;
  }

  findOne(id: number) {
    return `This action returns a #${id} course`;
  }

  update(id: number, _updateCourseDto: UpdateCourseDto) {
    return `This action updates a #${id} course`;
  }

  remove(id: number) {
    return `This action removes a #${id} course`;
  }
}
