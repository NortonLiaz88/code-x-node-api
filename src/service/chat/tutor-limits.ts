import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { TutorRefusal } from 'src/infra/postgresql/tutor-metrics.repository';

/**
 * The longest question a student can send, in characters. The tutor
 * (code-x-ai) has the same limit. Code pasted from a lesson fits.
 */
export const MAX_QUESTION_LENGTH = 4000;

export const QUESTION_TOO_LONG = `Sua pergunta passou de ${MAX_QUESTION_LENGTH} caracteres. Envie um texto menor.`;

/** Questions a student can ask in a day when TUTOR_DAILY_QUESTIONS isn't set. */
export const DEFAULT_DAILY_QUESTIONS = 50;

/**
 * Questions everyone together can ask in a day when
 * TUTOR_TOTAL_DAILY_QUESTIONS isn't set.
 */
export const DEFAULT_TOTAL_DAILY_QUESTIONS = 1000;

// 0 means no limit; anything that isn't a whole number from 0 up counts as
// not set.
const limitFrom = (value: string | undefined, notSet: number): number => {
  const text = (value ?? '').trim();
  const limit = Number(text);
  return text !== '' && Number.isInteger(limit) && limit >= 0 ? limit : notSet;
};

/** How many questions each student can ask the tutor in a day. */
export const dailyQuestionLimit = (env = process.env): number =>
  limitFrom(env.TUTOR_DAILY_QUESTIONS, DEFAULT_DAILY_QUESTIONS);

/** How many questions all students together can ask the tutor in a day. */
export const totalDailyQuestionLimit = (env = process.env): number =>
  limitFrom(env.TUTOR_TOTAL_DAILY_QUESTIONS, DEFAULT_TOTAL_DAILY_QUESTIONS);

/** From this many questions left in the day, an answer says how many. */
export const QUESTIONS_LEFT_FROM = 10;

/**
 * What an answer adds when the day's questions are about to end, so the
 * app can tell the student before the last one. Nothing otherwise.
 */
export const questionsLeft = (
  left: number | null,
): { questionsLeft?: number } =>
  left !== null && left <= QUESTIONS_LEFT_FROM ? { questionsLeft: left } : {};

export const TUTOR_DAILY_LIMIT = 'TUTOR_DAILY_LIMIT';

/** What the student reads after the day's last question. */
export const TUTOR_DAILY_LIMIT_MESSAGE =
  'Você chegou ao limite de perguntas de hoje. Amanhã você pode perguntar de novo. As lições continuam abertas.';

/** Everyone together asked the day's total. */
export const TUTOR_TOTAL_LIMIT = 'TUTOR_TOTAL_LIMIT';

export const TUTOR_TOTAL_LIMIT_MESSAGE =
  'O tutor já recebeu o máximo de perguntas de hoje. Amanhã você pode perguntar de novo. As lições continuam abertas.';

/** The student has other questions still being answered. */
export const TUTOR_AT_ONCE_LIMIT = 'TUTOR_AT_ONCE_LIMIT';

export const TUTOR_AT_ONCE_LIMIT_MESSAGE =
  'O tutor ainda está respondendo suas outras perguntas. Espere uma resposta chegar e envie esta pergunta de novo.';

const REFUSALS: Record<TutorRefusal, { error: string; message: string }> = {
  day: { error: TUTOR_DAILY_LIMIT, message: TUTOR_DAILY_LIMIT_MESSAGE },
  total: { error: TUTOR_TOTAL_LIMIT, message: TUTOR_TOTAL_LIMIT_MESSAGE },
  'at-once': {
    error: TUTOR_AT_ONCE_LIMIT,
    message: TUTOR_AT_ONCE_LIMIT_MESSAGE,
  },
};

export class TutorLimitDto {
  @ApiProperty({ example: 429 })
  statusCode: number;

  @ApiProperty({
    enum: [TUTOR_DAILY_LIMIT, TUTOR_TOTAL_LIMIT, TUTOR_AT_ONCE_LIMIT],
  })
  error: string;

  @ApiProperty({ example: TUTOR_DAILY_LIMIT_MESSAGE })
  message: string;
}

export class TutorLimitException extends HttpException {
  constructor(refusal: TutorRefusal) {
    const body: TutorLimitDto = {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      ...REFUSALS[refusal],
    };
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}
