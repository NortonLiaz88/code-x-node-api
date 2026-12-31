import { NotFoundException } from '@nestjs/common';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { ActivityService } from './activity.service';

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

    expect(lesson).toEqual({ question: '2 * 3?', alternatives: {} });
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
    });
  });

  // What a seeded lesson may send: everything but what grading reads.
  it.each(lessonTemplates.python.map((lesson) => [lesson.question, lesson]))(
    'sends nothing that tells the answer: %s',
    async (_question, lesson) => {
      const sent = await makeSut(lesson).sut.getLesson('python', ID);
      const { answer, other_answers, explanations, ...rest } = lesson;
      const text = JSON.stringify(sent);
      const inJson = (secret: unknown) => JSON.stringify(secret).slice(1, -1);

      expect(sent).toEqual(rest);
      for (const explanation of Object.values(explanations ?? {})) {
        expect(text).not.toContain(inJson(explanation));
      }
      // The options of the other kinds hold the answer; the lines, out of
      // order, must not hold the finished program.
      if (lesson.template_name === 'code_organization') {
        for (const order of [answer, ...((other_answers as string[]) ?? [])]) {
          expect(text).not.toContain(inJson(order));
        }
      }
    },
  );

  it('sends an explanation to read whole', async () => {
    const explanation = lessonTemplates.python.find(
      ({ template_name }) => template_name === 'explanation',
    );

    expect(await makeSut(explanation).sut.getLesson('python', ID)).toEqual(
      explanation,
    );
    expect(explanation.steps).toEqual(expect.any(Array));
  });

  it('says when the options are what the program could show', async () => {
    const { sut } = makeSut({ answer: '6', options_are_output: true });

    expect(await sut.getLesson('python', ID)).toEqual({
      options_are_output: true,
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
});
