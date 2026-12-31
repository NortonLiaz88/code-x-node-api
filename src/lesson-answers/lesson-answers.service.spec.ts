import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ROLES_KEY, RolesGuard } from 'src/main/usecases/auth/roles.guard';
import { AdminLessonAnswersController } from './lesson-answers.controller';
import {
  LessonAnswersService,
  MINIMUM_STUDENTS_FOR_TOTALS,
  Totals,
} from './lesson-answers.service';
import {
  CurrentLesson,
  PrismaAnswerStore,
  SavedAnswer,
  currentLessonOf,
} from './lesson-answers.store';

const LESSON: CurrentLesson = {
  recordId: 'py-V2-1',
  version: 2,
  course: 'python',
  type: 'multiple_choice',
  question: 'O que este programa mostra?',
  options: ['b', 'c', 'd'],
};

// What the answers of one student to LESSON look like once saved.
const answersOf = (
  student: number,
  choices: string[],
  version = LESSON.version,
  recordId = LESSON.recordId,
): SavedAnswer[] =>
  choices.map((choice, index) => ({
    student,
    recordId,
    version,
    choice,
    attempt: index + 1,
    correct: choice === 'a',
    revealed: false,
  }));
const shownTo = (student: number, version = LESSON.version): SavedAnswer => ({
  student,
  recordId: LESSON.recordId,
  version,
  choice: null,
  attempt: null,
  correct: false,
  revealed: true,
});

const makeSut = (answers: SavedAnswer[], lessons = [LESSON]) => {
  const service = new LessonAnswersService(
    { answers: async () => answers },
    { lessons: async () => lessons },
  );
  const totals = async () => (await service.totals()).lessons;
  const first = async () => (await totals())[0] as Totals;
  return { service, totals, first };
};

// Five students: three right at once, one who chose b and then the right
// one, one who chose b, then c, saw the answer and then answered right.
const FIVE = [
  ...answersOf(1, ['a']),
  ...answersOf(2, ['a']),
  ...answersOf(3, ['a']),
  ...answersOf(4, ['b', 'a']),
  ...answersOf(5, ['b', 'c', 'b']),
  shownTo(5),
  { ...answersOf(5, ['a'])[0], attempt: 4 },
];

describe('LessonAnswersService.totals', () => {
  it('counts students, right the first time, each wrong option and answers shown', async () => {
    const { first } = makeSut(FIVE);

    expect(await first()).toEqual({
      recordId: 'py-V2-1',
      version: 2,
      current: true,
      course: 'python',
      type: 'multiple_choice',
      question: 'O que este programa mostra?',
      tooFew: false,
      students: 5,
      firstTries: 5,
      rightFirstTry: 3,
      answerShown: 1,
      wrongOptions: [
        { option: 'b', firstTry: 2, anyTry: 2 },
        { option: 'c', firstTry: 0, anyTry: 1 },
        { option: 'd', firstTry: 0, anyTry: 0 },
      ],
    });
  });

  it('lists a wrong option that nobody chose, with zeros', async () => {
    const { first } = makeSut(FIVE);

    const { wrongOptions } = await first();

    expect(wrongOptions.find(({ option }) => option === 'd')).toEqual({
      option: 'd',
      firstTry: 0,
      anyTry: 0,
    });
  });

  it('shows a wrong option chosen as often as the right one', async () => {
    const { first } = makeSut([
      ...answersOf(1, ['a']),
      ...answersOf(2, ['a']),
      ...answersOf(3, ['c', 'a']),
      ...answersOf(4, ['c', 'a']),
      ...answersOf(5, ['d']),
    ]);

    const { rightFirstTry, wrongOptions } = await first();

    expect(rightFirstTry).toBe(2);
    expect(wrongOptions[1]).toEqual({ option: 'c', firstTry: 2, anyTry: 2 });
  });

  it('counts a student once, however many times the same answer arrived', async () => {
    const twice = FIVE.flatMap((answer) => [answer, { ...answer }]);

    expect(await makeSut(twice).first()).toEqual(await makeSut(FIVE).first());
  });

  it("lists answers that were none of the options as 'other', last", async () => {
    const { first } = makeSut([...FIVE, ...answersOf(6, ['other', 'a'])]);

    const { students, wrongOptions } = await first();

    expect(students).toBe(6);
    expect(wrongOptions.map(({ option }) => option)).toEqual([
      'b',
      'c',
      'd',
      'other',
    ]);
    expect(wrongOptions[3]).toEqual({
      option: 'other',
      firstTry: 1,
      anyTry: 1,
    });
  });

  it('puts positions in the order of the lines, 10 after 9', async () => {
    const lesson = { ...LESSON, options: ['10', '2', '9', '1'] };

    const { wrongOptions } = await makeSut(FIVE, [lesson]).first();

    expect(wrongOptions.map(({ option }) => option)).toEqual([
      '1',
      '2',
      '9',
      '10',
      'b',
      'c',
    ]);
  });

  it(`has ${MINIMUM_STUDENTS_FOR_TOTALS} as the fewest students`, () => {
    expect(MINIMUM_STUDENTS_FOR_TOTALS).toBe(5);
  });

  it('says there are too few, with no numbers, below the fewest students', async () => {
    const four = FIVE.filter(({ student }) => student !== 1);

    const [lesson] = await makeSut(four).totals();

    expect(lesson).toEqual({
      recordId: 'py-V2-1',
      version: 2,
      current: true,
      course: 'python',
      type: 'multiple_choice',
      question: 'O que este programa mostra?',
      tooFew: true,
    });
    expect(
      Object.values(lesson).some((v) => typeof v === 'number' && v !== 2),
    ).toBe(false);
  });

  it('says the same for a lesson nobody answered', async () => {
    const [lesson] = await makeSut([]).totals();

    expect(lesson).toMatchObject({ recordId: 'py-V2-1', tooFew: true });
    expect(lesson).not.toHaveProperty('students');
  });

  it('counts students, not answers, towards the fewest students', async () => {
    const one = answersOf(1, ['b', 'c', 'd', 'b', 'c', 'a']);

    expect((await makeSut(one).totals())[0]).toMatchObject({ tooFew: true });
  });

  it('does not count a shown answer, or a read explanation, as an answer', async () => {
    const four = FIVE.filter(({ student }) => student !== 1);
    const read = { ...shownTo(8), revealed: false };

    const [lesson] = await makeSut([...four, shownTo(6), read]).totals();

    expect(lesson).toMatchObject({ tooFew: true });
  });

  it('keeps each version apart, and hides the one with too few students', async () => {
    const { totals } = makeSut([
      ...FIVE,
      ...answersOf(6, ['d'], 1),
      ...answersOf(1, ['b'], 1),
    ]);

    const [current, earlier, ...rest] = await totals();

    expect(rest).toEqual([]);
    // Nothing of version 1 is in the numbers of version 2.
    expect(current).toMatchObject({ version: 2, current: true, students: 5 });
    expect((current as Totals).wrongOptions[2]).toMatchObject({ anyTry: 0 });
    expect(earlier).toEqual({
      recordId: 'py-V2-1',
      version: 1,
      current: false,
      course: 'python',
      type: 'multiple_choice',
      question: 'O que este programa mostra?',
      tooFew: true,
    });
  });

  it('gives no sum over versions or lessons to subtract from', async () => {
    const { service } = makeSut([...FIVE, ...answersOf(6, ['d'], 1)]);

    const result = await service.totals();

    expect(Object.keys(result).sort()).toEqual(['lessons', 'minimumStudents']);
    expect(result.minimumStudents).toBe(MINIMUM_STUDENTS_FOR_TOTALS);
  });

  it('lists only the options somebody chose for an earlier version', async () => {
    const earlier = FIVE.map((answer) => ({ ...answer, version: 1 }));

    const [current, old] = await makeSut(earlier).totals();

    expect(current).toMatchObject({ version: 2, tooFew: true });
    expect(old).toMatchObject({ version: 1, current: false, students: 5 });
    expect((old as Totals).wrongOptions.map(({ option }) => option)).toEqual([
      'b',
      'c',
    ]);
  });

  it('counts first tries apart from students who had tried before', async () => {
    // Student 5 had answered before versions were kept: this is try 2.
    const answers = FIVE.map((answer) =>
      answer.student === 5 && answer.attempt === 1
        ? { ...answer, attempt: 5 }
        : answer,
    );

    expect(await makeSut(answers).first()).toMatchObject({
      students: 5,
      firstTries: 4,
      rightFirstTry: 3,
      wrongOptions: [
        { option: 'b', firstTry: 1, anyTry: 2 },
        { option: 'c', firstTry: 0, anyTry: 1 },
        { option: 'd', firstTry: 0, anyTry: 0 },
      ],
    });
  });

  it('lists a lesson that is no longer anywhere after the others', async () => {
    const gone = FIVE.map((answer) => ({ ...answer, recordId: 'py-old-9' }));

    const [current, old] = await makeSut(gone).totals();

    expect(current).toMatchObject({ recordId: 'py-V2-1', tooFew: true });
    expect(old).toMatchObject({
      recordId: 'py-old-9',
      current: false,
      course: null,
      question: null,
      students: 5,
    });
  });

  it('never says who: no student, date or text of an answer', async () => {
    const answers = FIVE.map((answer) => ({
      ...answer,
      student: answer.student + 9000,
    }));

    const text = JSON.stringify(await makeSut(answers).service.totals());

    expect(text).not.toMatch(/900\d/);
    expect(text).not.toMatch(/student"|userId|email|createdAt|\d{4}-\d{2}-/);
  });
});

describe('currentLessonOf', () => {
  const document = {
    template_name: 'multiple_choice',
    question: 'Qual é o valor de x?',
    answer: '5',
    alternatives: { a: '8', b: '5', c: 'x', d: '13' },
    record: { id: 'py-V2-1', version: 3 },
  };

  it('reads the keys of the wrong options from the document', () => {
    expect(currentLessonOf('python', document)).toEqual({
      recordId: 'py-V2-1',
      version: 3,
      course: 'python',
      type: 'multiple_choice',
      question: 'Qual é o valor de x?',
      options: ['a', 'c', 'd'],
    });
  });

  it('reads the positions of a code ordering lesson', () => {
    const ordering = {
      template_name: 'code_organization',
      question: 'Mostre 6',
      code_lines: ['print(x)', 'x = x + 1', 'x = 5'],
      answer: 'x = 5\nx = x + 1\nprint(x)',
      record: { id: 'py-V3-4', version: 1 },
    };

    expect(currentLessonOf('python', ordering).options).toEqual(['1', '2']);
  });

  it('has none for an explanation, or a document without a record', () => {
    expect(
      currentLessonOf('python', { ...document, template_name: 'explanation' }),
    ).toBeNull();
    expect(currentLessonOf('python', { ...document, record: {} })).toBeNull();
  });

  it('still lists a document whose options cannot be read', () => {
    const broken = { ...document, alternatives: null };

    expect(currentLessonOf('python', broken)).toMatchObject({
      recordId: 'py-V2-1',
      options: [],
    });
  });
});

describe('PrismaAnswerStore', () => {
  const findMany = jest.fn(async (_query: any) => [
    {
      recordId: 'py-V2-1',
      recordVersion: 2,
      choice: 'b',
      attempt: 1,
      correct: false,
      revealed: false,
      userCourse: { userId: 7 },
    },
  ]);
  const store = new PrismaAnswerStore({ userActivity: { findMany } } as any);

  it('reads the rows of lessons with a record, by student', async () => {
    expect(await store.answers()).toEqual([
      {
        student: 7,
        recordId: 'py-V2-1',
        version: 2,
        choice: 'b',
        attempt: 1,
        correct: false,
        revealed: false,
      },
    ]);
    expect(findMany.mock.calls[0][0].where).toEqual({
      recordId: { not: null },
      recordVersion: { not: null },
    });
  });

  it('asks for nothing else about the student, and no dates', async () => {
    await store.answers();

    const { select } = findMany.mock.calls[0][0];
    expect(Object.keys(select).sort()).toEqual([
      'attempt',
      'choice',
      'correct',
      'recordId',
      'recordVersion',
      'revealed',
      'userCourse',
    ]);
    expect(select.userCourse).toEqual({ select: { userId: true } });
  });
});

describe('GET /admin/lesson-answers', () => {
  const contextFor = (role?: string) =>
    ({
      getHandler: () => AdminLessonAnswersController.prototype.totals,
      getClass: () => AdminLessonAnswersController,
      switchToHttp: () => ({
        getRequest: () => ({ user: role ? { payload: { role } } : undefined }),
      }),
    }) as unknown as ExecutionContext;
  const guard = new RolesGuard(new Reflector());

  it('is for admins only', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, AdminLessonAnswersController),
    ).toEqual(['ADMIN']);
    expect(guard.canActivate(contextFor('ADMIN'))).toBe(true);
  });

  it('answers 403 to a student, and to a token with no role', () => {
    expect(() => guard.canActivate(contextFor('STUDENT'))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});
