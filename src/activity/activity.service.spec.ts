import { NotFoundException } from '@nestjs/common';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { ExplanationLesson, Lesson } from 'src/lessons/lesson';
import { GradedLesson } from 'src/user-activities/grading';
import { ActivityService } from './activity.service';

// For the tests only: it can tell which option is right.
const withoutError = <T>({
  expected_error: _error,
  ...lesson
}: T & { expected_error?: string }) => lesson;

const ID = '67184d947555eb9485db5713';

const makeSut = (found: object | null, row: object | null = { id: 3 }) => {
  const findOne = jest.fn().mockResolvedValue(found);
  const connection = { collection: jest.fn().mockReturnValue({ findOne }) };
  const prisma = {
    activity: { findUnique: jest.fn().mockResolvedValue(row) },
  };
  const sut = new ActivityService(
    {} as any,
    {} as any,
    {} as any,
    connection as any,
    prisma as any,
  );
  return { sut, connection };
};

describe('ActivityService', () => {
  it('gives the student the lesson without its answer or explanations', async () => {
    const stored = {
      question: '2 * 3?',
      answer: '6',
      alternatives: {},
      explanations: { a: '5 seria uma soma.' },
    };
    const { sut, connection } = makeSut(stored);

    const lesson = await sut.getLesson('Python', ID);

    expect(lesson).toEqual({
      question: '2 * 3?',
      alternatives: {},
      status: 'draft',
    });
    expect(stored.answer).toBe('6');
    expect(stored.explanations).toEqual({ a: '5 seria uma soma.' });
    expect(connection.collection).toHaveBeenCalledWith('python');
  });

  it('keeps every right order of a code ordering lesson to itself', async () => {
    const { sut } = makeSut({
      template_name: 'code_organization',
      question: 'Mostre 6.',
      code_lines: ['print(x)', 'x = 6'],
      expected_output: '6',
      answer: 'x = 6\nprint(x)',
      other_answers: ['x = 6\nprint(x)'],
      explanations: { '1': 'O x precisa existir antes.' },
    });

    expect(await sut.getLesson('python', ID)).toEqual({
      template_name: 'code_organization',
      question: 'Mostre 6.',
      code_lines: ['print(x)', 'x = 6'],
      expected_output: '6',
      status: 'draft',
    });
  });

  // The worst case: a document that holds the lesson as it is written, with
  // its whole record.
  it.each(lessonTemplates.python.map((lesson) => [lesson.question, lesson]))(
    'sends nothing that tells the answer: %s',
    async (_question, lesson) => {
      const sent = await makeSut(lesson).sut.getLesson('python', ID);
      const { answer, other_answers, explanations, record, ...rest } =
        withoutError(lesson as Lesson & GradedLesson);
      const text = JSON.stringify(sent);
      const inJson = (secret: unknown) => JSON.stringify(secret).slice(1, -1);

      // Of the record, its id and version alone: they name the lesson in a
      // problem report, and tell nothing of the answer.
      expect(sent).toEqual({
        ...rest,
        status: 'draft',
        recordId: record.id,
        recordVersion: record.version,
      });
      for (const explanation of Object.values(explanations ?? {})) {
        expect(text).not.toContain(inJson(explanation));
      }
      // The mistakes are listed by the wrong options: what is left is right.
      expect(text).not.toContain('mistakes');
      expect(sent).not.toHaveProperty('record');
      // The options of the other kinds hold the answer; the lines, out of
      // order, must not hold the finished program.
      if (lesson.template_name === 'code_organization') {
        for (const order of [answer, ...(other_answers ?? [])]) {
          expect(text).not.toContain(inJson(order));
        }
      }
    },
  );

  it('sends an explanation to read whole, but for its record', async () => {
    const explanation = lessonTemplates.python.find(
      ({ template_name }) => template_name === 'explanation',
    ) as ExplanationLesson;
    const { record, ...content } = explanation;

    expect(await makeSut(explanation).sut.getLesson('python', ID)).toEqual({
      ...content,
      status: 'draft',
      recordId: record.id,
      recordVersion: record.version,
    });
    expect(content.steps).toEqual(expect.any(Array));
  });

  it('says whether the lesson is official or still a draft', async () => {
    const statusOf = async (stored: object) =>
      (await makeSut(stored).sut.getLesson('python', ID)).status;

    expect(await statusOf({ status: 'official' })).toBe('official');
    expect(await statusOf({ status: 'draft' })).toBe('draft');
    expect(await statusOf({})).toBe('draft');
    expect(await statusOf({ status: 'reviewed' })).toBe('draft');
    // The record's own status is not what students were given.
    expect(await statusOf({ record: { status: 'official' } })).toBe('draft');
  });

  it('names no record for a lesson whose record is not whole', async () => {
    const sent = await makeSut({ record: { id: 'py-V2-1' } }).sut.getLesson(
      'python',
      ID,
    );

    expect(sent).toEqual({ status: 'draft' });
  });

  it('says when the options are what the program could show', async () => {
    const { sut } = makeSut({ answer: '6', options_are_output: true });

    expect(await sut.getLesson('python', ID)).toEqual({
      options_are_output: true,
      status: 'draft',
    });
  });

  it('only reads lesson collections', async () => {
    const { sut, connection } = makeSut({ secret: true });

    await expect(sut.getLesson('users', ID)).rejects.toThrow(NotFoundException);
    expect(connection.collection).not.toHaveBeenCalled();
  });

  it('answers not found for a bad id or a lesson that is missing', async () => {
    await expect(makeSut({}).sut.getLesson('python', 'x')).rejects.toThrow(
      NotFoundException,
    );
    await expect(makeSut(null).sut.getLesson('python', ID)).rejects.toThrow(
      NotFoundException,
    );
    await expect(makeSut({}, null).sut.getActivity(ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  // A server that goes from the closed test to official lessons takes the
  // drafts out of the path. Someone may still have the id of one.
  it('is closed for a lesson out of the path: to open it, to grade it', async () => {
    const withdrawn = makeSut(
      { question: '2 * 3?', published: false },
      { id: 3, published: false },
    ).sut;

    await expect(withdrawn.getLesson('python', ID)).rejects.toThrow(
      NotFoundException,
    );
    await expect(withdrawn.getActivityByCourse('python', ID)).rejects.toThrow(
      NotFoundException,
    );
    await expect(withdrawn.getActivity(ID)).rejects.toThrow(NotFoundException);
  });

  it('finds a lesson of the path', async () => {
    const row = { id: 3, published: true };

    await expect(makeSut({}, row).sut.getActivity(ID)).resolves.toBe(row);
  });
});
