import { NotFoundException } from '@nestjs/common';
import { CoursesService } from './courses.service';

const lesson = (id: number) => ({ id, name: `Lesson ${id}` });

type Answer = { activityId: number; correct: boolean; revealed?: boolean };

const makeSut = (course: object | null, answers: Answer[] = []) => {
  const repository = {
    findActiveUserCourses: jest.fn().mockResolvedValue(course),
    findUserActivities: jest.fn().mockResolvedValue(answers),
  };
  return new CoursesService(repository as any);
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
