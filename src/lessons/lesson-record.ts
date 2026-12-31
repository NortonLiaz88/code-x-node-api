import { firstLineOutOfPlace, isRightAnswer } from '../user-activities/grading';
import { Lesson, LessonRecord, Review } from './lesson';

/** Whether a text is a day that exists, written YYYY-MM-DD. */
export const isRealDate = (text: unknown): boolean => {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  const date = new Date(`${text}T00:00:00Z`);
  // 2027-02-30 is read as 2 March: only a real day comes back unchanged.
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
};

const MISTAKE = /^(progmiscon:[A-Za-z]+|usp:P_[A-Z]+\d+|teacher:\S.*)$/;
export const UNCONFIRMED = 'unconfirmed';

/** Whether a mistake names a catalogue entry, a teacher, or says it has none yet. */
export const isMistake = (mistake: unknown): boolean =>
  typeof mistake === 'string' &&
  (mistake === UNCONFIRMED || MISTAKE.test(mistake));

const hasText = (text: unknown) => typeof text === 'string' && !!text.trim();

// An approval that counts: for this version, by someone with a name, on a day.
const approvedBy = (
  { reviews, version }: LessonRecord,
  role: Review['role'],
): Review | undefined =>
  reviews.find(
    (review) =>
      review.role === role &&
      review.approved === true &&
      review.version === version &&
      hasText(review.name) &&
      isRealDate(review.date),
  );

/**
 * What keeps a lesson from being official, in words for whoever is making
 * it so. Nothing, when it can be: a teacher who didn't write it and a person
 * who knows autism approved this version, students tried it, it has an
 * objective, and every mistake has a source or a teacher's name.
 */
export const whyNotOfficial = (record: LessonRecord): string[] => {
  const missing: string[] = [];
  const teacher = approvedBy(record, 'teacher');
  if (!teacher) {
    missing.push(`no teacher approved version ${record.version}`);
  } else if (teacher.name.trim() === record.writtenBy.trim()) {
    missing.push('the teacher who approved it is the one who wrote it');
  }
  if (!approvedBy(record, 'accessibility')) {
    missing.push(
      `no person who knows autism approved version ${record.version}`,
    );
  }
  if (!record.trial || !hasText(record.trial.note)) {
    missing.push('no note about a trial with students');
  } else if (!isRealDate(record.trial.date)) {
    missing.push('the trial has no real date');
  }
  if (!record.objective) {
    missing.push('no objective from the course map');
  }
  const unconfirmed = Object.entries(record.mistakes)
    .filter(([, mistake]) => mistake === UNCONFIRMED || !isMistake(mistake))
    .map(([key]) => key);
  if (unconfirmed.length) {
    missing.push(`no source for the mistake of: ${unconfirmed.join(', ')}`);
  }
  return missing;
};

/** Official by its status and by the rule: the status alone is not enough. */
export const isOfficial = (record: LessonRecord): boolean =>
  record.status === 'official' && whyNotOfficial(record).length === 0;

const everyOrder = (lines: string[]): string[][] =>
  lines.length < 2
    ? [lines]
    : lines.flatMap((line, index) =>
        everyOrder(lines.filter((_line, other) => other !== index)).map(
          (rest) => [line, ...rest],
        ),
      );

/**
 * What a lesson's mistakes must be listed by: the letters of its wrong
 * options, or, in code ordering, every position where the first line out of
 * place can be. An explanation to read has none.
 */
export const mistakeKeysOf = (lesson: Lesson): string[] => {
  if (lesson.template_name === 'explanation') {
    return [];
  }
  if (lesson.template_name === 'code_organization') {
    const positions = new Set<number>();
    for (const order of everyOrder(lesson.code_lines)) {
      const position = firstLineOutOfPlace(order.join('\n'), lesson);
      if (position) {
        positions.add(position);
      }
    }
    return [...positions].sort((a, b) => a - b).map(String);
  }
  return Object.entries(lesson.alternatives)
    .filter(
      ([, text]) => !isRightAnswer(lesson.template_name, text, lesson.answer),
    )
    .map(([letter]) => letter)
    .sort();
};
