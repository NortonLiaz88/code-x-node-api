import { ActivityType } from '@prisma/client';

const withoutSpaces = (text: string) => text.replace(/\s+/g, '');

/** Wrong answers to a lesson before the student may ask to see the answer. */
export const WRONG_ANSWERS_TO_SEE_ANSWER = 3;

/** What grading reads from a lesson document. */
export interface GradedLesson {
  answer?: string;
  alternatives?: Record<string, string>;
  /** Why each wrong option is wrong, by the option's letter. */
  explanations?: Record<string, string>;
}

// In code completion the student puts words in order and the app joins them,
// so spaces don't count. In multiple choice they do: "a b" and "ab" can be
// two different options.
const sameText = (type: ActivityType, sent: string, stored: string) =>
  type === ActivityType.code_completion_exercise
    ? withoutSpaces(sent) === withoutSpaces(stored)
    : sent.trim() === stored.trim();

/** Whether a response answers the lesson. */
export const isRightAnswer = (
  type: ActivityType,
  response: string,
  answer?: string,
): boolean => {
  if (!answer || !response) {
    return false;
  }
  return sameText(type, response, answer);
};

const hasOptions = (type: ActivityType) =>
  type === ActivityType.multiple_choice ||
  type === ActivityType.code_completion_exercise;

/**
 * Why the option the student sent is wrong, when the lesson says why. Never
 * for the right option: an explanation there would give the answer away.
 */
export const explanationFor = (
  type: ActivityType,
  response: string,
  lesson: GradedLesson,
): string | undefined => {
  if (!response || !hasOptions(type)) {
    return undefined;
  }
  const chosen = Object.entries(lesson.alternatives ?? {}).find(
    ([, text]) => typeof text === 'string' && sameText(type, response, text),
  );
  if (!chosen || isRightAnswer(type, chosen[1], lesson.answer)) {
    return undefined;
  }
  const explanation = lesson.explanations?.[chosen[0]];
  return typeof explanation === 'string' && explanation.trim()
    ? explanation
    : undefined;
};
