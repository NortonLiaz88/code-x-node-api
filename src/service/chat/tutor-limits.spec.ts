import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SendMessageDto } from 'src/main/dto/chat/send-message.dto.ts/send-message.dto';
import { fieldErrorsFrom } from 'src/main/dto/error/field-errors';
import {
  DEFAULT_DAILY_QUESTIONS,
  DEFAULT_TOTAL_DAILY_QUESTIONS,
  MAX_QUESTION_LENGTH,
  QUESTION_TOO_LONG,
  dailyQuestionLimit,
  totalDailyQuestionLimit,
} from './tutor-limits';

describe('the length of a question', () => {
  const errorsOf = async (message: unknown) =>
    fieldErrorsFrom(
      await validate(
        plainToInstance(SendMessageDto, {
          referenceId: '5b8f2c1e-1f3a-4c1d-9a0e-2f6c9d1e7a10',
          message,
        }),
      ),
    );

  it('is 4000 characters at most', () => {
    expect(MAX_QUESTION_LENGTH).toBe(4000);
  });

  it('accepts a question of exactly the limit', async () => {
    expect(await errorsOf('a'.repeat(MAX_QUESTION_LENGTH))).toEqual([]);
  });

  it('refuses a longer one with a short text in Portuguese', async () => {
    expect(await errorsOf('a'.repeat(MAX_QUESTION_LENGTH + 1))).toEqual([
      {
        field: 'message',
        message:
          'Sua pergunta passou de 4000 caracteres. Envie um texto menor.',
      },
    ]);
    expect(QUESTION_TOO_LONG).toContain(String(MAX_QUESTION_LENGTH));
  });
});

describe('TUTOR_DAILY_QUESTIONS', () => {
  it('is 50 when not set', () => {
    expect(DEFAULT_DAILY_QUESTIONS).toBe(50);
    expect(dailyQuestionLimit({})).toBe(50);
    expect(dailyQuestionLimit({ TUTOR_DAILY_QUESTIONS: '' })).toBe(50);
  });

  it('is the number that was set', () => {
    expect(dailyQuestionLimit({ TUTOR_DAILY_QUESTIONS: '30' })).toBe(30);
  });

  it('is no limit when 0', () => {
    expect(dailyQuestionLimit({ TUTOR_DAILY_QUESTIONS: '0' })).toBe(0);
  });

  it('is 50 when it is not a whole number from 0 up', () => {
    for (const value of ['-1', '2.5', 'muitas', 'Infinity']) {
      expect(dailyQuestionLimit({ TUTOR_DAILY_QUESTIONS: value })).toBe(50);
    }
  });
});

describe('TUTOR_TOTAL_DAILY_QUESTIONS', () => {
  it('is 1000 when not set or not a whole number', () => {
    expect(DEFAULT_TOTAL_DAILY_QUESTIONS).toBe(1000);
    for (const value of [undefined, '', '-1', '2.5', 'muitas']) {
      expect(
        totalDailyQuestionLimit({ TUTOR_TOTAL_DAILY_QUESTIONS: value }),
      ).toBe(1000);
    }
  });

  it('is the number that was set, and 0 is no limit', () => {
    expect(
      totalDailyQuestionLimit({ TUTOR_TOTAL_DAILY_QUESTIONS: '300' }),
    ).toBe(300);
    expect(totalDailyQuestionLimit({ TUTOR_TOTAL_DAILY_QUESTIONS: '0' })).toBe(
      0,
    );
  });
});
