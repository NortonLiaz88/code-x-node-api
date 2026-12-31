import { NotFoundException } from '@nestjs/common';
import { CourseLevel, Language } from '@prisma/client';
import { ENROLMENT_ID, USER_ID, makeFakeDb } from '../../test/fake-db';
import { ProgressService } from 'src/progress/progress.service';
import { ProgressRepository } from 'src/progress/repository/progress.repository';
import { UserActivitiesRepository } from 'src/user-activities/repository/user-activities.repository';
import { CoursesService } from './courses.service';
import { CoursesRepository } from './repository/course.repository';

const lesson = (id: number) => ({ id, name: `Lesson ${id}` });

type Answer = { activityId: number; correct: boolean; revealed?: boolean };

const makeSut = (course: object | null, answers: Answer[] = []) => {
  const repository = {
    findActiveUserCourses: jest.fn().mockResolvedValue(course),
    findUserActivities: jest.fn().mockResolvedValue(answers),
  };
  return new CoursesService(repository as any, {} as any);
};

const states = async (answers: Answer[]) => {
  const course = { id: 1, activties: [lesson(10), lesson(11), lesson(12)] };
  const { activities } = await makeSut(course, answers).findActiveUserCourses(
    7,
  );
  return activities.map(({ enabled, finished, revealed }) =>
    revealed ? 'shown' : finished ? 'done' : enabled ? 'open' : 'locked',
  );
};

describe('CoursesService.findActiveUserCourses', () => {
  it('opens only the first lesson for a new student', async () => {
    expect(await states([])).toEqual(['open', 'locked', 'locked']);
  });

  it('opens the next lesson after a right answer', async () => {
    expect(await states([{ activityId: 10, correct: true }])).toEqual([
      'done',
      'open',
      'locked',
    ]);
  });

  it('keeps the next lesson locked after a wrong answer', async () => {
    expect(await states([{ activityId: 10, correct: false }])).toEqual([
      'open',
      'locked',
      'locked',
    ]);
  });

  it('keeps a lesson done when it is answered wrong later', async () => {
    expect(
      await states([
        { activityId: 10, correct: false },
        { activityId: 10, correct: true },
        { activityId: 10, correct: false },
      ]),
    ).toEqual(['done', 'open', 'locked']);
  });

  it('finishes a lesson whose answer was shown, and opens the next one', async () => {
    const course = { id: 1, activties: [lesson(10), lesson(11)] };
    const { activities } = await makeSut(course, [
      { activityId: 10, correct: false },
      { activityId: 10, correct: false, revealed: true },
    ]).findActiveUserCourses(7);

    expect(activities).toMatchObject([
      { id: 10, finished: true, enabled: true, revealed: true },
      { id: 11, finished: false, enabled: true, revealed: false },
    ]);
  });

  it('stops marking a lesson as shown once the student gets it right', async () => {
    const shown = { activityId: 10, correct: false, revealed: true };
    const right = { activityId: 10, correct: true };
    const wrong = { activityId: 10, correct: false };

    expect(await states([shown, wrong])).toEqual(['shown', 'open', 'locked']);
    expect(await states([shown, right])).toEqual(['done', 'open', 'locked']);
    expect(await states([right, shown])).toEqual(['shown', 'open', 'locked']);
  });

  it('finishes an explanation once it was read, and opens the next lesson', async () => {
    const course = {
      id: 1,
      activties: [{ ...lesson(10), type: 'explanation' }, lesson(11)],
    };
    const path = async (answers: Answer[]) =>
      (await makeSut(course, answers).findActiveUserCourses(7)).activities;

    expect(await path([])).toMatchObject([
      { type: 'explanation', finished: false, enabled: true },
      { finished: false, enabled: false },
    ]);
    // The row of a read explanation: neither right nor shown.
    expect(await path([{ activityId: 10, correct: false }])).toMatchObject([
      { finished: true, enabled: true, revealed: false },
      { finished: false, enabled: true, revealed: false },
    ]);
  });

  // Lessons 10 and 12 were the whole path when the student did them. Then 9
  // came before them, 11 between them, 13 and 14 after.
  it('keeps finished lessons open when new ones come before them', async () => {
    const course = {
      id: 1,
      activties: [
        { ...lesson(9), type: 'explanation' },
        lesson(10),
        { ...lesson(11), type: 'code_organization' },
        lesson(12),
        lesson(13),
        lesson(14),
      ],
    };
    const { activities } = await makeSut(course, [
      { activityId: 10, correct: true },
      { activityId: 12, correct: false, revealed: true },
    ]).findActiveUserCourses(7);

    expect(activities.map(({ finished }) => finished)).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
    ]);
    // 10 is open to do again though 9 was never read; 12 though 11 is new.
    expect(activities.map(({ enabled }) => enabled)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('says whether each lesson is a draft, and not that it is published', async () => {
    const course = {
      id: 1,
      activties: [
        { ...lesson(10), published: true, status: 'draft' },
        { ...lesson(11), published: true, status: 'official' },
      ],
    };

    const { activities } = await makeSut(course).findActiveUserCourses(7);

    expect(activities.map(({ status }) => status)).toEqual([
      'draft',
      'official',
    ]);
    expect(activities[0]).not.toHaveProperty('published');
  });

  it('says so when the student has no active course', async () => {
    await expect(makeSut(null).findActiveUserCourses(7)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns an empty path for a course with no lessons', async () => {
    const course = await makeSut({
      id: 1,
      activties: [],
    }).findActiveUserCourses(7);

    expect(course).toEqual({ id: 1, activities: [] });
  });
});

describe('CoursesService.findAll', () => {
  const course = (id: number, language: string, lessons: number) => ({
    id,
    name: `${language} - Beginner`,
    language,
    level: 'beginner',
    _count: { activties: lessons },
  });
  const finishedIn = (courseId: number) => ({ activity: { courseId } });

  const makeRepository = (enrolment: object | null) => ({
    findAllWithLessonCount: jest
      .fn()
      .mockResolvedValue([course(4, 'Python', 3), course(9, 'Kotlin', 0)]),
    findFinishedLessons: jest
      .fn()
      .mockResolvedValue([finishedIn(4), finishedIn(4)]),
    findActiveEnrolment: jest.fn().mockResolvedValue(enrolment),
  });

  it("lists every course with its lessons and the student's progress", async () => {
    const repository = makeRepository({ id: 51, courseId: 4 });
    const sut = new CoursesService(repository as any, {} as any);

    expect(await sut.findAll(7)).toEqual([
      {
        id: 4,
        name: 'Python - Beginner',
        language: 'Python',
        level: 'beginner',
        lessons: 3,
        finished: 2,
        active: true,
      },
      {
        id: 9,
        name: 'Kotlin - Beginner',
        language: 'Kotlin',
        level: 'beginner',
        lessons: 0,
        finished: 0,
        active: false,
      },
    ]);
  });

  it('asks the database the same three things for any number of courses', async () => {
    const repository = makeRepository(null);
    const sut = new CoursesService(repository as any, {} as any);

    const courses = await sut.findAll(7);

    expect(courses.map(({ active }) => active)).toEqual([false, false]);
    for (const query of Object.values(repository)) {
      expect(query).toHaveBeenCalledTimes(1);
    }
  });
});

// The real repositories and the per-student lock over an in-memory database.
describe('CoursesService.chooseCourse', () => {
  const PYTHON = { id: 1, language: 'Python', level: 'beginner' };
  const KOTLIN = { id: 8, language: 'Kotlin', level: 'beginner' };
  const kotlin = { language: Language.Kotlin, level: CourseLevel.beginner };
  const python = { language: Language.Python, level: CourseLevel.beginner };

  const makeSwitchSut = (options?: Parameters<typeof makeFakeDb>[0]) => {
    const db = makeFakeDb({ courses: [PYTHON, KOTLIN], ...options });
    const sut = new CoursesService(
      new CoursesRepository(db.prisma),
      new ProgressService(new ProgressRepository(db.prisma)),
    );
    const active = () => db.enrolments.filter((e) => e.active);
    return { sut, active, ...db };
  };

  it('makes the chosen course the only active one and answers with its path', async () => {
    const { sut, active, enrolments } = makeSwitchSut();

    const course = await sut.chooseCourse(USER_ID, kotlin);

    expect(course).toEqual({ ...KOTLIN, activities: [] });
    expect(active()).toMatchObject([{ courseId: KOTLIN.id }]);
    expect(enrolments).toHaveLength(2);
  });

  it('keeps the earlier enrolment and finds it again on the way back', async () => {
    const { sut, active, enrolments } = makeSwitchSut();

    await sut.chooseCourse(USER_ID, kotlin);
    await sut.chooseCourse(USER_ID, python);

    expect(active()).toMatchObject([{ id: ENROLMENT_ID, courseId: 1 }]);
    expect(enrolments).toHaveLength(2);
  });

  it('changes nothing when the course is already the active one', async () => {
    const { sut, enrolments, profile } = makeSwitchSut();
    const before = JSON.stringify({ enrolments, profile });

    const course = await sut.chooseCourse(USER_ID, python);

    expect(course).toMatchObject({ id: PYTHON.id, activities: [] });
    expect(JSON.stringify({ enrolments, profile })).toBe(before);
  });

  it('keeps one active course when two changes arrive together', async () => {
    const { sut, active, enrolments } = makeSwitchSut();

    await Promise.all([
      sut.chooseCourse(USER_ID, kotlin),
      sut.chooseCourse(USER_ID, kotlin),
    ]);

    expect(active()).toMatchObject([{ courseId: KOTLIN.id }]);
    expect(enrolments).toHaveLength(2);
  });

  it('needs the lock: without it, two changes at once collide', async () => {
    const { sut } = makeSwitchSut({ locks: false });

    await expect(
      Promise.all([
        sut.chooseCourse(USER_ID, kotlin),
        sut.chooseCourse(USER_ID, kotlin),
      ]),
    ).rejects.toThrow('Unique constraint failed');
  });

  it('gives a student with no active course one', async () => {
    const { sut, active } = makeSwitchSut({ enrolment: null });

    await sut.chooseCourse(USER_ID, kotlin);

    expect(active()).toMatchObject([{ courseId: KOTLIN.id }]);
  });

  it("makes the course's language the profile's active one", async () => {
    const { sut, profile } = makeSwitchSut();

    await sut.chooseCourse(USER_ID, kotlin);
    await sut.chooseCourse(USER_ID, python);
    await sut.chooseCourse(USER_ID, kotlin);

    expect(profile).toMatchObject({
      activeProgrammingLanguage: 'Kotlin',
      programmingLanguages: ['Python', 'Kotlin'],
    });
  });

  it('says calmly that a course does not exist, and changes nothing', async () => {
    const { sut, active } = makeSwitchSut({ courses: [PYTHON] });

    await expect(sut.chooseCourse(USER_ID, kotlin)).rejects.toThrow(
      new NotFoundException(
        'Este curso ainda não existe. Escolha outro da lista.',
      ),
    );
    expect(active()).toMatchObject([{ courseId: PYTHON.id }]);
  });

  it('saves an answer sent during the change, in the course of its lesson', async () => {
    const { sut, prisma, answers, active } = makeSwitchSut();
    const progress = new ProgressService(new ProgressRepository(prisma));
    const lesson = { id: 3, courseId: PYTHON.id };
    const answer = () =>
      progress.oneAnswerAtATime(USER_ID, (tx) =>
        new UserActivitiesRepository(prisma).saveUserActivity(
          true,
          USER_ID,
          lesson,
          { choice: 'a', recordId: null, recordVersion: null },
          tx,
        ),
      );

    await Promise.all([sut.chooseCourse(USER_ID, kotlin), answer()]);
    await Promise.all([answer(), sut.chooseCourse(USER_ID, python)]);

    expect(answers.map((a) => a.userCourseId)).toEqual([
      ENROLMENT_ID,
      ENROLMENT_ID,
    ]);
    expect(active()).toMatchObject([{ id: ENROLMENT_ID }]);
  });
});

// A lesson that was withdrawn has a row and maybe answers. None of the three
// questions the path and the course list ask may find it.
describe('CoursesRepository', () => {
  const PUBLISHED = { published: true };
  const makeRepository = () => {
    const prisma = {
      course: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      userActivity: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { sut: new CoursesRepository(prisma as any), prisma };
  };

  it('puts only published lessons in the path', async () => {
    const { sut, prisma } = makeRepository();

    await sut.findWithLessons(4);

    expect(prisma.course.findUnique.mock.calls[0][0].include).toMatchObject({
      activties: { where: PUBLISHED },
    });
  });

  it('counts only published lessons in a course', async () => {
    const { sut, prisma } = makeRepository();

    await sut.findAllWithLessonCount();

    expect(prisma.course.findMany.mock.calls[0][0].include).toEqual({
      _count: { select: { activties: { where: PUBLISHED } } },
    });
  });

  it('counts only published lessons as finished', async () => {
    const { sut, prisma } = makeRepository();

    await sut.findFinishedLessons(7);

    expect(prisma.userActivity.findMany.mock.calls[0][0].where).toMatchObject({
      userCourse: { userId: 7 },
      activity: PUBLISHED,
    });
  });
});
