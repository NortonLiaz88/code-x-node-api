import { ActivityType } from '@prisma/client';

const withoutSpaces = (text: string) => text.replace(/\s+/g, '');

/** Wrong answers to a lesson before the student may ask to see the answer. */
export const WRONG_ANSWERS_TO_SEE_ANSWER = 3;

/** What grading reads from a lesson document. */
export interface GradedLesson {
  answer?: string;
  /** Code ordering: other orders of the lines that are just as right. */
  other_answers?: string[];
  alternatives?: Record<string, string>;
  /**
   * Why each wrong option is wrong, by the option's letter. In code ordering,
   * by the position, from 1, of the first line that isn't in its place.
   */
  explanations?: Record<string, string>;
  /** What finds the lesson again, and its version: all students get of it. */
  record?: { id?: unknown; version?: unknown };
}

// Code ordering compares line by line. The indentation is part of a line;
// what comes after its last character, a "\r" included, is not.
const linesOf = (text: string) =>
  text.split('\n').map((line) => line.replace(/\s+$/, ''));

const sameLines = (sent: string[], stored: string[]) =>
  sent.length === stored.length &&
  sent.every((line, index) => line === stored[index]);

// In code completion the student puts words in order and the app joins them,
// so spaces don't count. In multiple choice they do: "a b" and "ab" can be
// two different options.
const sameText = (type: ActivityType, sent: string, stored: string) => {
  if (type === ActivityType.code_completion_exercise) {
    return withoutSpaces(sent) === withoutSpaces(stored);
  }
  if (type === ActivityType.code_organization) {
    return sameLines(linesOf(sent), linesOf(stored));
  }
  return sent.trim() === stored.trim();
};

const textsOf = (values: unknown): string[] =>
  Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];

/**
 * Whether a response answers the lesson. Only code ordering has other
 * answers: orders of the lines that make the same program.
 */
export const isRightAnswer = (
  type: ActivityType,
  response: string,
  answer?: string,
  otherAnswers?: string[],
): boolean => {
  if (!answer || !response) {
    return false;
  }
  const answers =
    type === ActivityType.code_organization
      ? [answer, ...textsOf(otherAnswers)]
      : [answer];
  return answers.some((right) => sameText(type, response, right));
};

const hasOptions = (type: ActivityType) =>
  type === ActivityType.multiple_choice ||
  type === ActivityType.code_completion_exercise;

const explanationAt = (lesson: GradedLesson, key: string) => {
  const explanation = lesson.explanations?.[key];
  return typeof explanation === 'string' && explanation.trim()
    ? explanation
    : undefined;
};

const sorted = (lines: string[]) => [...lines].sort();

const linesInPlace = (sent: string[], right: string[]) => {
  const firstOutOfPlace = sent.findIndex(
    (line, index) => line !== right[index],
  );
  return firstOutOfPlace === -1 ? sent.length : firstOutOfPlace;
};

/**
 * In code ordering, the position, from 1, of the first line that isn't in
 * its place. It is counted against the right order that agrees with the
 * student's for the longest: the one they were building. Undefined for a
 * right order, and for lines that aren't exactly the lesson's own.
 */
export const firstLineOutOfPlace = (
  response: string,
  lesson: GradedLesson,
): number | undefined => {
  const sent = linesOf(response);
  const rightOrders = [lesson.answer, ...textsOf(lesson.other_answers)]
    .filter((order): order is string => typeof order === 'string' && !!order)
    .map(linesOf);
  if (
    !rightOrders.length ||
    rightOrders.some((right) => sameLines(sent, right)) ||
    !sameLines(sorted(sent), sorted(rightOrders[0]))
  ) {
    return undefined;
  }
  return 1 + Math.max(...rightOrders.map((right) => linesInPlace(sent, right)));
};

// The option whose text was sent, as [letter, text].
const chosenOption = (
  type: ActivityType,
  response: string,
  lesson: GradedLesson,
) =>
  Object.entries(lesson.alternatives ?? {}).find(
    ([, text]) => typeof text === 'string' && sameText(type, response, text),
  );

/**
 * Why the option the student sent is wrong, when the lesson says why. Never
 * for the right option: an explanation there would give the answer away. In
 * code ordering, what the first line out of its place leaves undone.
 */
export const explanationFor = (
  type: ActivityType,
  response: string,
  lesson: GradedLesson,
): string | undefined => {
  if (!response) {
    return undefined;
  }
  if (type === ActivityType.code_organization) {
    const position = firstLineOutOfPlace(response, lesson);
    return position ? explanationAt(lesson, String(position)) : undefined;
  }
  if (!hasOptions(type)) {
    return undefined;
  }
  const chosen = chosenOption(type, response, lesson);
  if (!chosen || isRightAnswer(type, chosen[1], lesson.answer)) {
    return undefined;
  }
  return explanationAt(lesson, chosen[0]);
};

/** What is saved for a response that is none of the lesson's options. */
export const OTHER_CHOICE = 'other';
/** What is saved for a right order of the lines: it has no position. */
export const RIGHT_ORDER = 'right';

// A letter, a position from 1 to 99, or one of the two words above.
const CHOICE = /^([a-z]|[1-9]\d?|other|right)$/;

/**
 * Which option a response was, by the keys of the lesson's mistakes: the
 * option's letter, or in code ordering the position of the first line out
 * of place. Never the text that was sent: a response that is none of the
 * options is 'other'.
 */
export const choiceOf = (
  type: ActivityType,
  response: string,
  lesson: GradedLesson,
): string => {
  const choice = (): string | undefined => {
    if (typeof response !== 'string' || !response) {
      return undefined;
    }
    if (type === ActivityType.code_organization) {
      return isRightAnswer(type, response, lesson.answer, lesson.other_answers)
        ? RIGHT_ORDER
        : firstLineOutOfPlace(response, lesson)?.toString();
    }
    return hasOptions(type)
      ? chosenOption(type, response, lesson)?.[0]
      : undefined;
  };
  const key = choice();
  return key !== undefined && CHOICE.test(key) ? key : OTHER_CHOICE;
};
