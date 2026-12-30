import { NotFoundException } from '@nestjs/common';
import { UserActivitiesRepository } from './repository/user-activities.repository';
import { UserActivitiesService } from './user-activities.service';

const REWARD = {
  accumulatedDiamonds: 10,
  accumulatedExpirience: 20,
  accumulatedTime: 120,
  consecutiveDays: 1,
};
const NOTHING = {
  accumulatedDiamonds: 0,
  accumulatedExpirience: 0,
  accumulatedTime: 0,
  consecutiveDays: 1,
};

// A small table of answers behind the real repository. The student's
// enrolment (51) and the course it is for (1) have different ids.
const makeSut = (enrolment: { id: number } | null = { id: 51 }) => {
  const rows: any[] = [];
  const prisma = {
    userCourse: { findFirst: jest.fn().mockResolvedValue(enrolment) },
    userActivity: {
      create: jest.fn().mockImplementation(async ({ data }) => {
        rows.push(data);
        return { id: rows.length, ...data };
      }),
      findFirst: jest
        .fn()
        .mockImplementation(
          async ({ where }) =>
            rows.find(
              (row) =>
                row.activityId === where.activityId &&
                row.correct === where.correct,
            ) ?? null,
        ),
    },
  };
  const activities = {
    getActivity: jest
      .fn()
      .mockResolvedValue({ id: 3, type: 'code_completion_exercise' }),
    getActivityByCourse: jest.fn().mockResolvedValue({ answer: 'x = 1' }),
  };
  const progress = {
    update: jest.fn().mockResolvedValue(REWARD),
    withoutReward: jest.fn().mockResolvedValue(NOTHING),
  };
  const sut = new UserActivitiesService(
    activities as any,
    new UserActivitiesRepository(prisma as any),
    progress as any,
  );
  const answer = (response: string) =>
    sut.create(7, { courseName: 'Python', activityId: 'ref', response });
  return { answer, rows, prisma, progress };
};

describe('UserActivitiesService.create', () => {
  it('finishes the lesson and rewards a right answer', async () => {
    const { answer, rows } = makeSut();

    const result = await answer('x=1');

    expect(result).toMatchObject({ correct: true, finished: true });
    expect(result.progress).toEqual(REWARD);
    expect(rows).toHaveLength(1);
  });

  it('leaves the lesson open and rewards nothing for a wrong answer', async () => {
    const { answer, progress } = makeSut();

    const result = await answer('x=2');

    expect(result).toMatchObject({ correct: false, finished: false });
    expect(result.progress).toEqual(NOTHING);
    expect(progress.update).not.toHaveBeenCalled();
  });

  it('rewards the right answer that comes after a wrong one', async () => {
    const { answer, progress } = makeSut();

    await answer('x=2');
    const result = await answer('x=1');

    expect(result.progress).toEqual(REWARD);
    expect(progress.update).toHaveBeenCalledTimes(1);
  });

  it('rewards a lesson once, however many times it is done', async () => {
    const { answer, progress } = makeSut();

    await answer('x=1');
    const again = await answer('x=1');

    expect(again).toMatchObject({ correct: true, finished: true });
    expect(again.progress).toEqual(NOTHING);
    expect(progress.update).toHaveBeenCalledTimes(1);
  });

  it("saves the answer in the student's enrolment, not under the course id", async () => {
    const { answer, rows, prisma } = makeSut();

    await answer('x=1');

    expect(rows[0].userCourseId).toBe(51);
    expect(prisma.userCourse.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 7, active: true } }),
    );
  });

  it('says so when the student has no active course', async () => {
    const { answer, rows, progress } = makeSut(null);

    await expect(answer('x=1')).rejects.toThrow(NotFoundException);
    expect(rows).toHaveLength(0);
    expect(progress.update).not.toHaveBeenCalled();
  });
});
