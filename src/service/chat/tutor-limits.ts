import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

/**
 * The longest question a student can send, in characters. The tutor
 * (code-x-ai) has the same limit. Code pasted from a lesson fits.
 */
export const MAX_QUESTION_LENGTH = 4000;

export const QUESTION_TOO_LONG = `Sua pergunta passou de ${MAX_QUESTION_LENGTH} caracteres. Envie um texto menor.`;

/** Questions a student can ask in a day when TUTOR_DAILY_QUESTIONS isn't set. */
export const DEFAULT_DAILY_QUESTIONS = 100;

/**
 * How many questions each student can ask the tutor in a day, from
 * TUTOR_DAILY_QUESTIONS. 0 means no limit; anything that isn't a whole
 * number from 0 up counts as not set.
 */
export const dailyQuestionLimit = (env = process.env): number => {
  const text = (env.TUTOR_DAILY_QUESTIONS ?? '').trim();
  const limit = Number(text);
  return text !== '' && Number.isInteger(limit) && limit >= 0
    ? limit
    : DEFAULT_DAILY_QUESTIONS;
};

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

export class TutorDailyLimitDto {
  @ApiProperty({ example: 429 })
  statusCode: number;

  @ApiProperty({ example: TUTOR_DAILY_LIMIT })
  error: string;

  @ApiProperty({ example: TUTOR_DAILY_LIMIT_MESSAGE })
  message: string;
}

export class TutorDailyLimitException extends HttpException {
  constructor() {
    const body: TutorDailyLimitDto = {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: TUTOR_DAILY_LIMIT,
      message: TUTOR_DAILY_LIMIT_MESSAGE,
    };
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}
