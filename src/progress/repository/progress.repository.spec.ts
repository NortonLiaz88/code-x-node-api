import { NotFoundException } from '@nestjs/common';
import { USER_ID, makeFakeDb } from '../../../test/fake-db';
import { asDate } from '../study-day';
import { ProgressRepository, markStudyDay } from './progress.repository';

describe('ProgressRepository.oneAtATime', () => {
  it("locks the student's row before doing the work", async () => {
    const { prisma, statements } = makeFakeDb();
    const sut = new ProgressRepository(prisma);

    const result = await sut.oneAtATime(USER_ID, async () => {
      expect(statements).toEqual([
        'SELECT "id" FROM "User" WHERE "id" = ? FOR NO KEY UPDATE',
      ]);
      return 'done';
    });

    expect(result).toBe('done');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('runs two pieces of work for one student one after the other', async () => {
    const { prisma } = makeFakeDb();
    const sut = new ProgressRepository(prisma);
    const steps: string[] = [];
    const work = (name: string) => async () => {
      steps.push(`${name} starts`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      steps.push(`${name} ends`);
    };

    await Promise.all([
      sut.oneAtATime(USER_ID, work('first')),
      sut.oneAtATime(USER_ID, work('second')),
    ]);

    expect(steps).toEqual([
      'first starts',
      'first ends',
      'second starts',
      'second ends',
    ]);
  });
});

describe('ProgressRepository', () => {
  it('says so when the account has no profile', async () => {
    const { prisma } = makeFakeDb();
    const sut = new ProgressRepository(prisma);

    await expect(sut.profileIdOf(99)).rejects.toThrow(NotFoundException);
  });

  it('lists the study days of one month of the current year', async () => {
    const { prisma } = makeFakeDb();
    const sut = new ProgressRepository(prisma);
    for (const instant of [
      '2027-01-31T15:00:00Z',
      // 22:00 on 31 January in São Paulo.
      '2027-02-01T01:00:00Z',
      '2027-02-01T15:00:00Z',
      '2027-02-14T15:00:00Z',
      '2027-03-01T15:00:00Z',
    ]) {
      await markStudyDay(prisma, 4, new Date(instant));
    }

    const calendar = await sut.getActivityMonthCalendar(
      USER_ID,
      2,
      new Date('2027-06-01T12:00:00Z'),
    );

    expect(calendar).toEqual(['2027-02-01', '2027-02-14']);
  });
});

describe('markStudyDay', () => {
  it('lets the database skip a day that is already counted', async () => {
    const studyDay = { createMany: jest.fn().mockResolvedValue({ count: 0 }) };

    await markStudyDay(
      { studyDay } as any,
      4,
      new Date('2027-03-10T02:30:00Z'),
    );

    expect(studyDay.createMany).toHaveBeenCalledWith({
      data: [{ profileId: 4, day: asDate('2027-03-09') }],
      skipDuplicates: true,
    });
  });
});
