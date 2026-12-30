import { NotFoundException } from '@nestjs/common';
import { ENROLMENT_ID, USER_ID, makeFakeDb } from '../../test/fake-db';
import { ProgressService } from 'src/progress/progress.service';
import { ProgressRepository } from 'src/progress/repository/progress.repository';
import { UserActivitiesRepository } from './repository/user-activities.repository';
import { UserActivitiesService } from './user-activities.service';

const REWARD = { accumulatedDiamonds: 10, accumulatedExpirience: 20 };
const NOTHING = { accumulatedDiamonds: 0, accumulatedExpirience: 0 };

// The real repositories and progress service over an in-memory database.
// The student's enrolment (51) and the course it is for (1) have different ids.
const makeSut = (options?: Parameters<typeof makeFakeDb>[0]) => {
  const db = makeFakeDb(options);
  const activities = {
    getActivity: jest
      .fn()
      .mockResolvedValue({ id: 3, type: 'code_completion_exercise' }),
    getActivityByCourse: jest.fn().mockResolvedValue({ answer: 'x = 1' }),
  };
  const sut = new UserActivitiesService(
    activities as any,
    new UserActivitiesRepository(db.prisma),
    new ProgressService(new ProgressRepository(db.prisma)),
  );
  const answer = (response: string) =>
    sut.create(USER_ID, { courseName: 'Python', activityId: 'ref', response });
  return { answer, ...db };
};

describe('UserActivitiesService.create', () => {
  it('finishes the lesson and rewards a right answer', async () => {
    const { answer, answers, progressRows } = makeSut();

    const result = await answer('x=1');

    expect(result).toMatchObject({ correct: true, finished: true });
    expect(result.progress).toMatchObject(REWARD);
    expect(answers).toHaveLength(1);
    expect(progressRows[0]).toMatchObject(REWARD);
  });

  it('leaves the lesson open and rewards nothing for a wrong answer', async () => {
    const { answer, progressRows } = makeSut();

    const result = await answer('x=2');

    expect(result).toMatchObject({ correct: false, finished: false });
    expect(result.progress).toMatchObject(NOTHING);
    expect(progressRows).toHaveLength(0);
  });

  it('rewards the right answer that comes after a wrong one', async () => {
    const { answer, progressRows } = makeSut();

    await answer('x=2');
    const result = await answer('x=1');

    expect(result.progress).toMatchObject(REWARD);
    expect(progressRows[0]).toMatchObject(REWARD);
  });

  it('rewards a lesson once, however many times it is done', async () => {
    const { answer, progressRows } = makeSut();

    await answer('x=1');
    const again = await answer('x=1');

    expect(again).toMatchObject({ correct: true, finished: true });
    expect(again.progress).toMatchObject(NOTHING);
    expect(progressRows[0]).toMatchObject(REWARD);
  });

  it('rewards once when two right answers arrive at the same moment', async () => {
    const { answer, answers, progressRows } = makeSut();

    const results = await Promise.all([answer('x=1'), answer('x=1')]);

    expect(results.map((r) => r.progress.accumulatedDiamonds)).toEqual([10, 0]);
    expect(answers).toHaveLength(2);
    expect(progressRows[0]).toMatchObject(REWARD);
  });

  // Why the lock is there: the same two answers, without it.
  it('would reward both of them without the row lock', async () => {
    const { answer, progressRows } = makeSut({ locks: false });

    await Promise.all([answer('x=1'), answer('x=1')]);

    expect(progressRows[0].accumulatedDiamonds).toBe(20);
  });

  it('counts a day with two answers, right or wrong, as one study day', async () => {
    const { answer, studyDays } = makeSut();

    await answer('x=2');
    const result = await answer('x=1');

    expect(studyDays).toHaveLength(1);
    expect(result.progress).toMatchObject({
      studyDaysThisMonth: 1,
      studyDaysTotal: 1,
      consecutiveDays: 1,
    });
  });

  it("saves the answer in the student's enrolment, not under the course id", async () => {
    const { answer, answers } = makeSut();

    await answer('x=1');

    expect(answers[0].userCourseId).toBe(ENROLMENT_ID);
  });

  it('says so when the student has no active course', async () => {
    const { answer, answers, progressRows, studyDays } = makeSut({
      enrolment: null,
    });

    await expect(answer('x=1')).rejects.toThrow(NotFoundException);
    expect(answers).toHaveLength(0);
    expect(progressRows).toHaveLength(0);
    expect(studyDays).toHaveLength(0);
  });
});
