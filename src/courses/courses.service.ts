import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import {
  ChooseCourseDto,
  CourseEntity,
  CourseSummaryDto,
} from './dto/course-response.dto';
import { lessonPath } from './lesson-path';
import { CoursesRepository } from './repository/course.repository';
import { ProgressService } from 'src/progress/progress.service';
import { Db } from 'src/progress/repository/progress.repository';

const NO_SUCH_COURSE = 'Este curso ainda não existe. Escolha outro da lista.';

const countByCourse = (lessons: { activity: { courseId: number } }[]) => {
  const count = new Map<number, number>();
  for (const { activity } of lessons) {
    count.set(activity.courseId, (count.get(activity.courseId) ?? 0) + 1);
  }
  return count;
};

@Injectable()
export class CoursesService {
  constructor(
    private readonly courseRepository: CoursesRepository,
    private readonly progressService: ProgressService,
  ) {}

  public async findActiveUserCourses(userId: number) {
    const course = await this.courseRepository.findActiveUserCourses(userId);
    if (!course) {
      throw new NotFoundException('No active course found for this user');
    }
    return await this.withPath(userId, course);
  }

  /** Every course, with this student's progress in each. */
  public async findAll(userId: number): Promise<CourseSummaryDto[]> {
    // Three queries, however many courses there are.
    const [courses, finishedLessons, enrolment] = await Promise.all([
      this.courseRepository.findAllWithLessonCount(),
      this.courseRepository.findFinishedLessons(userId),
      this.courseRepository.findActiveEnrolment(userId),
    ]);
    const finished = countByCourse(finishedLessons);
    return courses.map(({ _count, ...course }) => ({
      ...course,
      lessons: _count.activties,
      finished: finished.get(course.id) ?? 0,
      active: course.id === enrolment?.courseId,
    }));
  }

  /**
   * Changes the student's course, and answers with its path. It waits its
   * turn with the student's answers: one sent at the same moment is saved
   * before the change or after it, never in between.
   */
  public async chooseCourse(userId: number, choice: ChooseCourseDto) {
    const { language, level } = choice;
    const chosen = await this.courseRepository.findByChoice(language, level);
    if (!chosen) {
      throw new NotFoundException(NO_SUCH_COURSE);
    }
    return await this.progressService.oneAnswerAtATime(userId, async (tx) => {
      const repository = this.courseRepository;
      const current = await repository.findActiveEnrolment(userId, tx);
      if (current?.courseId !== chosen.id) {
        await repository.activate(userId, chosen, tx);
        await repository.followCourseInProfile(userId, chosen.language, tx);
      }
      const course = await repository.findWithLessons(chosen.id, tx);
      return await this.withPath(userId, course, tx);
    });
  }

  private async withPath(userId: number, course: CourseEntity, db?: Db) {
    const { activties: lessons = [], ...details } = course;
    const answers = await this.courseRepository.findUserActivities(userId, db);
    return { ...details, activities: lessonPath(lessons, answers) };
  }

  create(_createCourseDto: CreateCourseDto) {
    return 'This action adds a new course';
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
