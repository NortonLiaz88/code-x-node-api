import { Injectable } from '@nestjs/common';
import { ActivityType, Course, CourseLevel, Language } from '@prisma/client';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { Db } from 'src/progress/repository/progress.repository';
import { CourseEntity } from '../entities/course.entity';
import { findCourse } from '../course-for';

// The path needs the same order every time: lessons with a position first,
// then the others as they always were, by id.
const IN_PATH_ORDER = [
  { position: { sort: 'asc' as const, nulls: 'last' as const } },
  { id: 'asc' as const },
];

// A lesson that was withdrawn is not in the path, nor in any count. What
// students did in it stays saved.
const PUBLISHED = { published: true };

@Injectable()
export class CoursesRepository {
  constructor(private readonly prismaService: PrismaClientService) {}

  /** The student's active course with its lessons in order, or null. */
  public async findActiveUserCourses(
    userId: number,
    db: Db = this.prismaService,
  ): Promise<CourseEntity | null> {
    const enrolment = await this.findActiveEnrolment(userId, db);
    return enrolment && (await this.findWithLessons(enrolment.courseId, db));
  }

  public async findWithLessons(
    courseId: number,
    db: Db = this.prismaService,
  ): Promise<CourseEntity | null> {
    return await db.course.findUnique({
      where: { id: courseId },
      include: { activties: { where: PUBLISHED, orderBy: IN_PATH_ORDER } },
    });
  }

  /** The student's answers and shown answers, oldest first. */
  public async findUserActivities(userId: number, db: Db = this.prismaService) {
    const userActivities = await db.userActivity.findMany({
      where: {
        userCourse: {
          userId: userId,
        },
      },
      orderBy: { id: 'asc' },
    });
    return userActivities;
  }

  public async findByChoice(
    language: Language,
    level: CourseLevel,
  ): Promise<Course | null> {
    return await findCourse(this.prismaService, language, level);
  }

  /** Every course with how many lessons it has, in a fixed order. */
  public async findAllWithLessonCount() {
    return await this.prismaService.course.findMany({
      // Enums sort as they are declared: Python first, beginner first.
      orderBy: [{ language: 'asc' }, { level: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { activties: { where: PUBLISHED } } } },
    });
  }

  /**
   * The course of each lesson the student finished (answered right, saw the
   * answer of, or read, for an explanation), one entry per lesson, in
   * whichever enrolment it was.
   */
  public async findFinishedLessons(userId: number) {
    return await this.prismaService.userActivity.findMany({
      where: {
        userCourse: { userId },
        activity: PUBLISHED,
        OR: [
          { correct: true },
          { revealed: true },
          { activity: { type: ActivityType.explanation } },
        ],
      },
      distinct: ['activityId'],
      select: { activityId: true, activity: { select: { courseId: true } } },
    });
  }

  // The oldest one, as answers use, should a student ever have two.
  public async findActiveEnrolment(
    userId: number,
    db: Db = this.prismaService,
  ) {
    return await db.userCourse.findFirst({
      where: { userId, active: true },
      orderBy: { id: 'asc' },
      select: { id: true, courseId: true },
    });
  }

  /**
   * Makes the course the student's only active one. An earlier enrolment in
   * it is used again, so its answers are found where they were; the course
   * left behind keeps its enrolment and answers. Run it under the student's
   * lock (ProgressService.oneAnswerAtATime).
   */
  public async activate(userId: number, course: Course, tx: Db) {
    // First, so the database never sees two active enrolments.
    await tx.userCourse.updateMany({
      where: { userId, active: true },
      data: { active: false },
    });
    const earlier = await tx.userCourse.findFirst({
      where: { userId, courseId: course.id },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    if (earlier) {
      await tx.userCourse.update({
        where: { id: earlier.id },
        data: { active: true },
      });
    } else {
      await tx.userCourse.create({
        data: {
          userId,
          courseId: course.id,
          active: true,
          experience: 0,
          courseLevel: course.level,
        },
      });
    }
  }

  /**
   * The Account screen shows the profile's active language: it follows the
   * course. The knowledge level stays what the student said at sign-up.
   */
  public async followCourseInProfile(
    userId: number,
    language: Language,
    tx: Db,
  ) {
    const profile = await tx.profile.findUnique({
      where: { userId },
      select: { programmingLanguages: true },
    });
    if (!profile) {
      return;
    }
    const known = profile.programmingLanguages ?? [];
    await tx.profile.update({
      where: { userId },
      data: {
        activeProgrammingLanguage: language,
        programmingLanguages: known.includes(language)
          ? known
          : [...known, language],
      },
    });
  }
}
