import { ConflictException, NotFoundException } from '@nestjs/common';
import { ENROLMENT_ID, USER_ID, makeFakeDb } from '../../test/fake-db';
import { ProgressService } from 'src/progress/progress.service';
import { ProgressRepository } from 'src/progress/repository/progress.repository';
import { UserActivitiesRepository } from './repository/user-activities.repository';
import { UserActivitiesService } from './user-activities.service';

const REWARD = { accumulatedDiamonds: 10, accumulatedExpirience: 20 };
const NOTHING = { accumulatedDiamonds: 0, accumulatedExpirience: 0 };
const EXPLANATION = 'Com 2, x guardaria outro valor.';
const SHOWN = { activityId: 'ref', correctAnswer: 'x = 1', revealed: true };

// The real repositories and progress service over an in-memory database.
// The student's enrolment (51) and the course it is for (1) have different ids.
const makeSut = (options?: Parameters<typeof makeFakeDb>[0]) => {
  const db = makeFakeDb(options);
  const activities = {
    getActivity: jest.fn().mockResolvedValue({
      id: 3,
      courseId: 1,
      type: 'code_completion_exercise',
    }),
    getActivityByCourse: jest.fn().mockResolvedValue({
      answer: 'x = 1',
      alternatives: { a: 'x = 1', b: 'x = 2', c: 'x = 3' },
      explanations: { b: EXPLANATION },
    }),
  };
  const sut = new UserActivitiesService(
    activities as any,
    new UserActivitiesRepository(db.prisma),
    new ProgressService(new ProgressRepository(db.prisma)),
  );
  const answer = (response: string) =>
    sut.create(USER_ID, { courseName: 'Python', activityId: 'ref', response });
  const seeAnswer = () =>
    sut.revealAnswer(USER_ID, { courseName: 'Python', activityId: 'ref' });
  const answerWrong = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await answer('x=2');
    }
  };
  return { answer, answerWrong, seeAnswer, activities, ...db };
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

  it("saves the answer in the lesson's course when the student has left it", async () => {
    const { answer, answers, enrolments } = makeSut();
    enrolments[0].active = false;
    enrolments.push({ id: 60, courseId: 8, active: true });

    await answer('x=1');

    expect(answers[0].userCourseId).toBe(ENROLMENT_ID);
  });

  it("saves the answer in the active course when the student was never in the lesson's", async () => {
    const { answer, answers } = makeSut({
      enrolment: { id: 60, courseId: 8 } as any,
    });

    await answer('x=1');

    expect(answers[0].userCourseId).toBe(60);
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

  it('never sends the right answer back', async () => {
    const { answer } = makeSut();

    expect(await answer('x=2')).not.toHaveProperty('correctAnswer');
    expect(await answer('x=1')).not.toHaveProperty('correctAnswer');
  });

  it('explains the wrong option that was chosen, when the lesson says why', async () => {
    const { answer } = makeSut();

    expect((await answer('x=2')).explanation).toBe(EXPLANATION);
    expect(await answer('x=3')).not.toHaveProperty('explanation');
    expect(await answer('y=9')).not.toHaveProperty('explanation');
    expect(await answer('x=1')).not.toHaveProperty('explanation');
  });

  it('counts wrong answers, the one just sent included', async () => {
    const { answer } = makeSut();

    const counts = [];
    for (let i = 0; i < 4; i++) {
      const { wrongAnswers, canSeeAnswer } = await answer('x=2');
      counts.push([wrongAnswers, canSeeAnswer]);
    }

    expect(counts).toEqual([
      [1, false],
      [2, false],
      [3, true],
      [4, true],
    ]);
  });

  it('starts counting again after a right answer, also in a lesson done again', async () => {
    const { answer, answerWrong } = makeSut();

    await answerWrong(2);
    expect(await answer('x=1')).toMatchObject({
      wrongAnswers: 0,
      canSeeAnswer: false,
    });
    expect(await answer('x=2')).toMatchObject({
      wrongAnswers: 1,
      canSeeAnswer: false,
    });
  });

  it("counts each lesson's wrong answers apart", async () => {
    const { answer, answerWrong, activities } = makeSut();

    await answerWrong(2);
    activities.getActivity.mockResolvedValue({
      id: 4,
      type: 'multiple_choice',
    });

    expect(await answer('x = 2')).toMatchObject({ wrongAnswers: 1 });
  });
});

describe('UserActivitiesService.revealAnswer', () => {
  it('refuses before the third wrong answer and saves nothing', async () => {
    const { answerWrong, seeAnswer, answers } = makeSut();

    await expect(seeAnswer()).rejects.toThrow(ConflictException);
    await answerWrong(2);
    await expect(seeAnswer()).rejects.toThrow(ConflictException);
    expect(answers).toHaveLength(2);
  });

  it('shows the answer after three wrong ones and saves that it was shown', async () => {
    const { answerWrong, seeAnswer, answers, studyDays } = makeSut();

    await answerWrong(3);
    const shown = await seeAnswer();

    expect(shown).toEqual(SHOWN);
    expect(answers[3]).toMatchObject({
      userCourseId: ENROLMENT_ID,
      activityId: 3,
      correct: false,
      revealed: true,
      finished: true,
    });
    expect(studyDays).toHaveLength(1);
  });

  it('gives the same answer when asked again and saves nothing new', async () => {
    const { answerWrong, seeAnswer, answers } = makeSut();

    await answerWrong(3);
    await seeAnswer();

    expect(await seeAnswer()).toEqual(SHOWN);
    expect(answers).toHaveLength(4);
  });

  it('saves it once when asked twice at the same moment', async () => {
    const { answerWrong, seeAnswer, answers } = makeSut();

    await answerWrong(3);
    const shown = await Promise.all([seeAnswer(), seeAnswer()]);

    expect(shown).toEqual([SHOWN, SHOWN]);
    expect(answers.filter((row) => row.revealed)).toHaveLength(1);
  });

  it('earns nothing for the lesson afterwards, even answered right', async () => {
    const { answer, answerWrong, seeAnswer, progressRows } = makeSut();

    await answerWrong(3);
    await seeAnswer();
    const result = await answer('x=1');
    const again = await answer('x=1');

    expect(result).toMatchObject({ correct: true, finished: true });
    expect(result.progress).toMatchObject(NOTHING);
    expect(again.progress).toMatchObject(NOTHING);
    expect(progressRows).toHaveLength(0);
  });

  it('keeps what a lesson answered right before had earned', async () => {
    const { answer, answerWrong, seeAnswer, progressRows } = makeSut();

    await answer('x=1');
    await answerWrong(3);
    await seeAnswer();
    await answer('x=1');

    expect(progressRows[0]).toMatchObject(REWARD);
  });

  it('counts wrong answers from the shown answer on', async () => {
    const { answer, answerWrong, seeAnswer } = makeSut();

    await answerWrong(3);
    await seeAnswer();

    expect(await answer('x=2')).toMatchObject({
      wrongAnswers: 1,
      canSeeAnswer: false,
    });
    await expect(seeAnswer()).rejects.toThrow(ConflictException);
  });

  it('refuses once the student got the lesson right', async () => {
    const { answer, answerWrong, seeAnswer } = makeSut();

    await answerWrong(3);
    await answer('x=1');

    await expect(seeAnswer()).rejects.toThrow(ConflictException);
  });

  it('never both rewards and shows when the two arrive at the same moment', async () => {
    const answerFirst = makeSut();
    await answerFirst.answerWrong(3);
    const [graded, refused] = await Promise.allSettled([
      answerFirst.answer('x=1'),
      answerFirst.seeAnswer(),
    ]);
    expect(graded).toMatchObject({ value: { progress: REWARD } });
    expect(refused.status).toBe('rejected');
    expect(answerFirst.answers.some((row) => row.revealed)).toBe(false);

    const showFirst = makeSut();
    await showFirst.answerWrong(3);
    const [shown, unrewarded] = await Promise.all([
      showFirst.seeAnswer(),
      showFirst.answer('x=1'),
    ]);
    expect(shown).toEqual(SHOWN);
    expect(unrewarded.progress).toMatchObject(NOTHING);
    expect(showFirst.progressRows).toHaveLength(0);
  });

  it('says not found for a lesson with no answer, or no active course', async () => {
    const noAnswer = makeSut();
    noAnswer.activities.getActivityByCourse.mockResolvedValue({ code: 'x' });
    await expect(noAnswer.seeAnswer()).rejects.toThrow(NotFoundException);

    const { answers, seeAnswer } = makeSut({ enrolment: null });
    answers.push(
      ...[1, 2, 3].map((id) => ({ id, activityId: 3, correct: false })),
    );
    await expect(seeAnswer()).rejects.toThrow(NotFoundException);
    expect(answers).toHaveLength(3);
  });
});
