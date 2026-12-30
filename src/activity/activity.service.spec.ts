import { NotFoundException } from '@nestjs/common';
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
