import { PROFILE_ID, USER_ID, makeFakeDb } from '../../test/fake-db';
import { FieldValidationPipe } from '../main/dto/error/field-errors';
import { StudyMonthDto, StudyYearDto } from './dto/study-calendar.dto';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';
import { ProgressRepository } from './repository/progress.repository';

const makeSut = (options?: Parameters<typeof makeFakeDb>[0]) => {
  const db = makeFakeDb(options);
  const sut = new ProgressService(new ProgressRepository(db.prisma));
  const answerAt = (instant: string, earnsReward = false) =>
    sut.oneAnswerAtATime(USER_ID, (tx) =>
      sut.recordAnswer(tx, USER_ID, earnsReward, new Date(instant)),
    );
  return { sut, answerAt, ...db };
};

describe('ProgressService.recordAnswer', () => {
  it('counts two answers on one day as one study day', async () => {
    const { answerAt, studyDays } = makeSut();

    await answerAt('2027-03-09T13:00:00Z');
    const progress = await answerAt('2027-03-09T19:00:00Z');

    expect(studyDays).toHaveLength(1);
    expect(progress).toMatchObject({
      studyDaysThisMonth: 1,
      studyDaysTotal: 1,
      consecutiveDays: 1,
    });
  });

  it('keeps an evening in São Paulo on one day while UTC changes date', async () => {
    const { answerAt } = makeSut();

    // 20:30 and 21:30 on 9 March in São Paulo: 23:30 and 00:30 in UTC.
    await answerAt('2027-03-09T23:30:00Z');
    const progress = await answerAt('2027-03-10T00:30:00Z');

    expect(progress.studyDaysTotal).toBe(1);
  });

  it('starts a new day at midnight in São Paulo, not in UTC', async () => {
    const { answerAt } = makeSut();

    // 23:30 on 9 March and 00:30 on 10 March in São Paulo: one date in UTC.
    await answerAt('2027-03-10T02:30:00Z');
    const progress = await answerAt('2027-03-10T03:30:00Z');

    expect(progress).toMatchObject({ studyDaysTotal: 2, consecutiveDays: 2 });
  });

  it('counts the month again from the first day, and keeps the total', async () => {
    const { answerAt } = makeSut();

    await answerAt('2027-01-30T15:00:00Z');
    const january = await answerAt('2027-01-31T15:00:00Z');
    // 22:00 on 31 January in São Paulo, already February in UTC.
    const stillJanuary = await answerAt('2027-02-01T01:00:00Z');
    const february = await answerAt('2027-02-01T15:00:00Z');

    expect(january).toMatchObject({ studyDaysThisMonth: 2, studyDaysTotal: 2 });
    expect(stillJanuary).toMatchObject({ studyDaysThisMonth: 2 });
    expect(february).toMatchObject({
      studyDaysThisMonth: 1,
      studyDaysTotal: 3,
      consecutiveDays: 3,
    });
  });

  it('adds the reward to the balance only when the answer earned it', async () => {
    const { answerAt, progressRows } = makeSut({
      progress: { accumulatedDiamonds: 30, accumulatedExpirience: 40 },
    });

    const rewarded = await answerAt('2027-03-09T13:00:00Z', true);
    const nothing = await answerAt('2027-03-09T13:05:00Z');

    expect(rewarded).toMatchObject({
      accumulatedDiamonds: 10,
      accumulatedExpirience: 20,
    });
    expect(nothing).toMatchObject({
      accumulatedDiamonds: 0,
      accumulatedExpirience: 0,
    });
    expect(progressRows[0]).toMatchObject({
      accumulatedDiamonds: 40,
      accumulatedExpirience: 60,
    });
  });

  it('never makes up a study time', async () => {
    const { answerAt } = makeSut();

    const progress = await answerAt('2027-03-09T13:00:00Z', true);

    expect(progress.accumulatedTime).toBeNull();
  });

  it('works for an account that has no progress row yet', async () => {
    const { answerAt, progressRows } = makeSut();

    await answerAt('2027-03-09T13:00:00Z', true);

    expect(progressRows).toEqual([
      expect.objectContaining({
        profileId: PROFILE_ID,
        accumulatedDiamonds: 10,
        accumulatedExpirience: 20,
      }),
    ]);
  });
});

describe('ProgressService.summary', () => {
  it('reports the balance, what was counted and the study days', async () => {
    const { sut, answerAt, answers, conversations, explanations } = makeSut({
      progress: {
        accumulatedDiamonds: 30,
        accumulatedExpirience: 60,
        // What older versions left in the row is not reported.
        consecutiveDays: 41,
        exercises: 0,
        accumulatedTime: 180,
      },
    });
    answers.push(
      { correct: true },
      { correct: false },
      { correct: true },
      // A shown answer is neither an exercise nor done.
      { correct: false, revealed: true },
      // Nor is an explanation that was read.
      { activityId: 9, correct: false, finished: true },
    );
    explanations.push(9);
    conversations.push(
      { profileId: PROFILE_ID, lastMessageAt: new Date() },
      { profileId: PROFILE_ID, lastMessageAt: null },
    );
    await answerAt('2027-03-05T13:00:00Z');
    await answerAt('2027-03-08T13:00:00Z');

    const summary = await sut.summary(
      USER_ID,
      PROFILE_ID,
      new Date('2027-03-09T13:00:00Z'),
    );

    expect(summary).toEqual({
      id: 1,
      profileId: PROFILE_ID,
      accumulatedDiamonds: 30,
      accumulatedExpirience: 60,
      exercises: 3,
      done: 2,
      chat: 1,
      accumulatedTime: null,
      studyDaysThisMonth: 2,
      studyDaysTotal: 2,
      consecutiveDays: 1,
    });
  });

  it('starts at zero instead of null for an account without a row', async () => {
    const { sut, progressRows } = makeSut();

    const summary = await sut.summary(USER_ID, PROFILE_ID);

    expect(summary).toMatchObject({
      accumulatedDiamonds: 0,
      exercises: 0,
      studyDaysThisMonth: 0,
      consecutiveDays: 0,
    });
    expect(progressRows).toHaveLength(1);
  });
});

describe('ProgressService.update', () => {
  it('adds a reward without counting a study day', async () => {
    const { sut, studyDays, progressRows } = makeSut();

    const progress = await sut.update(USER_ID);

    expect(progress).toMatchObject({ accumulatedDiamonds: 10 });
    expect(progressRows[0].accumulatedDiamonds).toBe(10);
    expect(studyDays).toHaveLength(0);
  });
});

describe('ProgressService.getActivityMonthCalendar', () => {
  afterEach(() => jest.useRealTimers());

  it('lists the month of the year that was asked for', async () => {
    const { sut, answerAt } = makeSut();
    await answerAt('2026-03-09T13:00:00Z');
    await answerAt('2027-03-10T13:00:00Z');

    const { calendar } = await sut.getActivityMonthCalendar(USER_ID, 3, 2026);

    expect(calendar).toEqual(['2026-03-09']);
  });

  it('is still in the old year on the last evening of it in São Paulo', async () => {
    const { sut, answerAt } = makeSut();
    // 23:30 on 31 December 2026 in São Paulo.
    const now = '2027-01-01T02:30:00Z';
    jest.useFakeTimers({ now: new Date(now), doNotFake: ['nextTick'] });
    await answerAt(now);

    const { calendar } = await sut.getActivityMonthCalendar(USER_ID, 12);

    expect(calendar).toEqual(['2026-12-31']);
  });

  it('gets the month and the year from the address, as numbers', async () => {
    const { sut } = makeSut();
    const asked = jest.spyOn(sut, 'getActivityMonthCalendar');
    const controller = new ProgressController(sut);
    const student = { payload: { id: USER_ID } };

    await controller.getActivityMonthCalendar(
      student,
      { month: '3' as any },
      { year: '2026' as any },
    );
    await controller.getActivityMonthCalendar(
      student,
      { month: '3' as any },
      {},
    );

    expect(asked.mock.calls).toEqual([
      [USER_ID, 3, 2026],
      [USER_ID, 3, undefined],
    ]);
  });

  const pipe = new FieldValidationPipe();
  const check = (value: object, metatype: any) =>
    pipe.transform(value, { type: 'query', metatype });

  it.each(['1', '12'])('takes month %s', async (month) => {
    await expect(check({ month }, StudyMonthDto)).resolves.toBeDefined();
  });

  it.each(['0', '13', '1.5', 'março'])('refuses month %s', async (month) => {
    await expect(check({ month }, StudyMonthDto)).rejects.toThrow();
  });

  it('takes no year, and refuses one that makes no sense', async () => {
    await expect(check({}, StudyYearDto)).resolves.toBeDefined();
    await expect(check({ year: '2027' }, StudyYearDto)).resolves.toBeDefined();
    await expect(check({ year: '27' }, StudyYearDto)).rejects.toThrow();
    await expect(check({ year: 'x' }, StudyYearDto)).rejects.toThrow();
  });
});
