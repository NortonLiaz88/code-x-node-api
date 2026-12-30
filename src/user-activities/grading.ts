import { ActivityType } from '@prisma/client';

const withoutSpaces = (text: string) => text.replace(/\s+/g, '');

/**
 * Whether a response answers the lesson. In code completion the student puts
 * words in order and the app joins them, so spaces don't count. In multiple
 * choice they do: "a b" and "ab" can be two different options.
 */
export const isRightAnswer = (
  type: ActivityType,
  response: string,
  answer?: string,
): boolean => {
  if (!answer || !response) {
    return false;
  }
  return type === ActivityType.code_completion_exercise
    ? withoutSpaces(response) === withoutSpaces(answer)
    : response.trim() === answer.trim();
};
