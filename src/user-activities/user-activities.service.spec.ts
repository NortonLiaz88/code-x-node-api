import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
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
  const read = () =>
    sut.read(USER_ID, { courseName: 'Python', activityId: 'ref' });
  const answerWrong = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await answer('x=2');
    }
  };
  return { answer, answerWrong, seeAnswer, read, activities, ...db };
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

describe('UserActivitiesService with a code ordering lesson', () => {
  const RIGHT = 'x = 5\nx = x + 1\nprint(x)';
  const makeOrderingSut = () => {
    const sut = makeSut();
    sut.activities.getActivity.mockResolvedValue({
      id: 3,
      courseId: 1,
      type: 'code_organization',
    });
    sut.activities.getActivityByCourse.mockResolvedValue({
      code_lines: ['print(x)', 'x = x + 1', 'x = 5'],
      answer: RIGHT,
      other_answers: ['x = 5\nprint(x)\nx = x + 1'],
      explanations: { '1': 'O x precisa existir antes.' },
    });
    return sut;
  };

  it('rewards the right order, with the line ends a phone may send', async () => {
    const { answer } = makeOrderingSut();

    const result = await answer('x = 5\r\nx = x + 1 \r\nprint(x)');

    expect(result).toMatchObject({ correct: true, finished: true });
    expect(result.progress).toMatchObject(REWARD);
  });

  it('takes another right order as right', async () => {
    const { answer } = makeOrderingSut();

    expect(await answer('x = 5\nprint(x)\nx = x + 1')).toMatchObject({
      correct: true,
      finished: true,
    });
  });

  it('explains the first line out of place, and counts the wrong answer', async () => {
    const { answer } = makeOrderingSut();

    expect(await answer('print(x)\nx = 5\nx = x + 1')).toMatchObject({
      correct: false,
      finished: false,
      wrongAnswers: 1,
      explanation: 'O x precisa existir antes.',
    });
    // Lines the lesson doesn't have: wrong, with nothing to explain.
    const other = await answer('x = 6\nprint(x)');
    expect(other).toMatchObject({ correct: false, wrongAnswers: 2 });
    expect(other).not.toHaveProperty('explanation');
  });

  it('shows the finished program, with its line breaks, after three wrong orders', async () => {
    const { answer, seeAnswer } = makeOrderingSut();

    for (let i = 0; i < 3; i++) {
      await answer('print(x)\nx = 5\nx = x + 1');
    }

    expect(await seeAnswer()).toEqual({ ...SHOWN, correctAnswer: RIGHT });
  });
});

describe('what UserActivitiesService keeps of an answer', () => {
  const VERSION = { recordId: 'py-V2-1', recordVersion: 2 };
  const makeRecordSut = (record: unknown = { id: 'py-V2-1', version: 2 }) => {
    const sut = makeSut();
    const lesson = {
      answer: 'x = 1',
      alternatives: { a: 'x = 1', b: 'x = 2', c: 'x = 3' },
      explanations: { b: EXPLANATION },
      record,
    };
    sut.activities.getActivityByCourse.mockImplementation(async () => lesson);
    return { ...sut, lesson };
  };

  it('saves which option it was, the try, and the version of the lesson', async () => {
    const { answer, answers } = makeRecordSut();

    await answer('x=3');
    await answer('x=2');
    await answer('x=1');

    expect(answers).toMatchObject([
      { choice: 'c', attempt: 1, correct: false, ...VERSION },
      { choice: 'b', attempt: 2, correct: false, ...VERSION },
      { choice: 'a', attempt: 3, correct: true, ...VERSION },
    ]);
  });

  it("saves 'other', and nowhere the text, for what is none of the options", async () => {
    const { answer, answers } = makeRecordSut();
    const typed = 'meu nome é Ana e eu moro em Manaus';

    const result = await answer(typed);

    expect(answers[0]).toMatchObject({ choice: 'other', correct: false });
    expect(JSON.stringify(answers)).not.toContain('Ana');
    expect(JSON.stringify(result)).not.toContain('Ana');
    // An option is saved as its letter, not as its text either.
    await answer('x = 2');
    expect(JSON.stringify(answers)).not.toContain('x = 2');
  });

  it('saves the position of the first line out of place in code ordering', async () => {
    const { answer, answers, activities, lesson } = makeRecordSut();
    activities.getActivity.mockResolvedValue({
      id: 3,
      courseId: 1,
      type: 'code_organization',
    });
    Object.assign(lesson, {
      answer: 'x = 5\nx = x + 1\nprint(x)',
      other_answers: ['x = 5\nprint(x)\nx = x + 1'],
    });

    await answer('x = 5\nx = x + 1\nx = 5');
    await answer('print(x)\nx = 5\nx = x + 1');
    await answer('x = 5\nprint(x)\nx = x + 1');

    expect(answers.map((row) => [row.choice, row.attempt])).toEqual([
      ['other', 1],
      ['1', 2],
      ['right', 3],
    ]);
  });

  it('gives one first try when two answers arrive at the same moment', async () => {
    const { answer, answers } = makeRecordSut();

    await Promise.all([answer('x=2'), answer('x=2')]);

    expect(answers.map((row) => row.attempt)).toEqual([1, 2]);
  });

  // Why the count of tries is under the lock: the same two, without it.
  it('would give two first tries without the row lock', async () => {
    const sut = makeSut({ locks: false });

    await Promise.all([sut.answer('x=2'), sut.answer('x=2')]);

    expect(sut.answers.map((row) => row.attempt)).toEqual([1, 1]);
  });

  it('counts the tries of each version, and of each lesson, apart', async () => {
    const { answer, answers, lesson, activities } = makeRecordSut();

    await answer('x=2');
    lesson.record = { id: 'py-V2-1', version: 3 };
    await answer('x=2');
    await answer('x=2');
    activities.getActivity.mockResolvedValue({
      id: 4,
      courseId: 1,
      type: 'code_completion_exercise',
    });
    await answer('x=2');

    expect(answers.map((r) => [r.recordVersion, r.attempt])).toEqual([
      [2, 1],
      [3, 1],
      [3, 2],
      [3, 1],
    ]);
  });

  it('counts an answer from before versions were kept as an earlier try', async () => {
    const { answer, answers } = makeRecordSut();
    answers.push({ id: 1, activityId: 3, finished: false, correct: false });

    await answer('x=1');

    expect(answers[1]).toMatchObject({ choice: 'a', attempt: 2, ...VERSION });
  });

  it('keeps the version, and no choice or try, when the answer is shown', async () => {
    const { answerWrong, seeAnswer, answer, answers } = makeRecordSut();

    await answerWrong(3);
    await seeAnswer();
    await answer('x=1');

    expect(answers[3]).toMatchObject({ revealed: true, ...VERSION });
    expect(answers[3].choice).toBeUndefined();
    expect(answers[3].attempt).toBeUndefined();
    // The shown answer was not a try: the next answer is the fourth.
    expect(answers[4]).toMatchObject({ choice: 'a', attempt: 4 });
  });

  it('grades and saves the answer to a lesson that has no record', async () => {
    for (const record of [undefined, null, 'x', { id: {}, version: 'x' }]) {
      const { answer, answers, lesson } = makeRecordSut();
      lesson.record = record;

      const result = await answer('x=1');

      expect(result).toMatchObject({ correct: true, finished: true });
      expect(result.progress).toMatchObject(REWARD);
      expect(answers[0]).toMatchObject({
        choice: 'a',
        attempt: 1,
        recordId: null,
        recordVersion: null,
      });
    }
  });

  it('grades and saves the answer when the document cannot be read for it', async () => {
    const { answer, answers, lesson } = makeRecordSut();
    Object.defineProperty(lesson, 'record', {
      get: () => {
        throw new Error('no record');
      },
    });

    const result = await answer('x=1');

    expect(result).toMatchObject({ correct: true, finished: true });
    expect(result.progress).toMatchObject(REWARD);
    expect(answers[0]).toMatchObject({ choice: 'a', recordId: null });
  });

  it('adds nothing to what the student gets back', async () => {
    const { answer, answers } = makeRecordSut();

    const result = await answer('x=2');

    expect(answers[0]).toMatchObject({ choice: 'b', attempt: 1, ...VERSION });
    for (const field of ['choice', 'attempt', 'recordId', 'recordVersion']) {
      expect(result).not.toHaveProperty(field);
    }
  });
});

describe('UserActivitiesService.read', () => {
  const READ = { activityId: 'ref', finished: true };
  const makeReadSut = (options?: Parameters<typeof makeFakeDb>[0]) => {
    const sut = makeSut(options);
    sut.activities.getActivity.mockResolvedValue({
      id: 3,
      courseId: 1,
      type: 'explanation',
    });
    sut.activities.getActivityByCourse.mockResolvedValue({ steps: [] });
    return sut;
  };

  it('finishes the explanation, earns nothing and counts the study day', async () => {
    const { read, answers, progressRows, studyDays } = makeReadSut();

    const result = await read();

    expect(result).toEqual({
      ...READ,
      progress: {
        ...NOTHING,
        accumulatedTime: null,
        studyDaysThisMonth: 1,
        studyDaysTotal: 1,
        consecutiveDays: 1,
      },
    });
    expect(answers).toMatchObject([
      {
        userCourseId: ENROLMENT_ID,
        activityId: 3,
        finished: true,
        correct: false,
        revealed: false,
      },
    ]);
    expect(progressRows).toHaveLength(0);
    expect(studyDays).toHaveLength(1);
  });

  it('is not an answer: no choice, try or version is saved', async () => {
    const { read, answers, activities } = makeReadSut();
    activities.getActivityByCourse.mockResolvedValue({
      record: { id: 'py-V2-0', version: 1 },
    });

    await read();

    expect(answers).toHaveLength(1);
    for (const field of ['choice', 'attempt', 'recordId', 'recordVersion']) {
      expect(answers[0][field]).toBeUndefined();
    }
  });

  it('answers the same when read again, and saves nothing new', async () => {
    const { read, answers, progressRows, studyDays } = makeReadSut();

    const first = await read();
    const again = await read();

    expect(again).toEqual(first);
    expect(answers).toHaveLength(1);
    expect(progressRows).toHaveLength(0);
    expect(studyDays).toHaveLength(1);
  });

  it('saves it once when read twice at the same moment', async () => {
    const { read, answers } = makeReadSut();

    const results = await Promise.all([read(), read()]);

    expect(results).toMatchObject([READ, READ]);
    expect(answers).toHaveLength(1);
  });

  it('makes the day a study day also when it was read on an earlier one', async () => {
    const { read, answers, studyDays, activities } = makeReadSut();
    answers.push({ id: 1, activityId: 3, finished: true, correct: false });

    await read();

    expect(answers).toHaveLength(1);
    expect(studyDays).toHaveLength(1);
    // The document was looked for, in the collection the request named.
    expect(activities.getActivityByCourse).toHaveBeenCalledWith(
      'Python',
      'ref',
    );
  });

  it('refuses a lesson that is not an explanation, and saves nothing', async () => {
    const { read, answers, studyDays, activities } = makeSut();

    await expect(read()).rejects.toThrow(BadRequestException);
    activities.getActivity.mockResolvedValue({
      id: 3,
      type: 'code_organization',
    });
    await expect(read()).rejects.toThrow(BadRequestException);

    expect(answers).toHaveLength(0);
    expect(studyDays).toHaveLength(0);
  });

  it('says not found for an unknown lesson, and saves nothing', async () => {
    const noRow = makeReadSut();
    noRow.activities.getActivity.mockRejectedValue(new NotFoundException());
    await expect(noRow.read()).rejects.toThrow(NotFoundException);

    const noDocument = makeReadSut();
    noDocument.activities.getActivityByCourse.mockRejectedValue(
      new NotFoundException(),
    );
    await expect(noDocument.read()).rejects.toThrow(NotFoundException);

    const noCourse = makeReadSut({ enrolment: null });
    await expect(noCourse.read()).rejects.toThrow(NotFoundException);

    for (const { answers, studyDays } of [noRow, noDocument, noCourse]) {
      expect(answers).toHaveLength(0);
      expect(studyDays).toHaveLength(0);
    }
  });

  it('cannot be answered, or have an answer shown, and nothing is saved', async () => {
    const { answer, seeAnswer, answers, studyDays, activities } = makeReadSut();

    await expect(answer('x=1')).rejects.toThrow(BadRequestException);
    await expect(seeAnswer()).rejects.toThrow(BadRequestException);

    expect(answers).toHaveLength(0);
    expect(studyDays).toHaveLength(0);
    expect(activities.getActivityByCourse).not.toHaveBeenCalled();
  });
});
