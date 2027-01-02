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

// The entries about Python in the catalogue of IME-USP (Bosse et al., 2021,
// arXiv 2104.12542), by their code there. Those without P_ were also seen in
// C. The list is closed, so a code that isn't in the catalogue is refused.
const USP_ENTRIES = new Set([
  ...['G1', 'V1', 'V3', 'IF2', 'OF2', 'OF4', 'RE1', 'SS2', 'RS2'],
  ...['P_V2', 'P_V4', 'P_V5', 'P_IF4', 'P_OF5', 'P_AE2', 'P_SS1'],
  ...['P_RS1', 'P_SRS1', 'P_MDA1', 'P_F8'],
]);

// Table A.1 of Sorva, Visual Program Simulation in Introductory Programming
// Education (Aalto, 2012), numbers its entries from 1 to this one.
const LAST_SORVA_ENTRY = 162;

const isSource = (mistake: string): boolean => {
  const [, catalogue, entry] = /^([a-z]+):(.*)$/.exec(mistake) ?? [];
  switch (catalogue) {
    case 'progmiscon':
      return /^[A-Za-z]+$/.test(entry);
    case 'usp':
      return USP_ENTRIES.has(entry);
    case 'sorva':
      return /^[1-9]\d*$/.test(entry) && Number(entry) <= LAST_SORVA_ENTRY;
    case 'teacher':
      return /^\S/.test(entry);
    default:
      return false;
  }
};

export const UNCONFIRMED = 'unconfirmed';

/** Whether a mistake names a catalogue entry, a teacher, or says it has none yet. */
export const isMistake = (mistake: unknown): boolean =>
  typeof mistake === 'string' && (mistake === UNCONFIRMED || isSource(mistake));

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
 * it so. Nothing, when it can be: a teacher who didn't write it approved this
 * version, it has an objective, and every mistake has a source or a teacher's
 * name. Reviews of accessibility and trials with students are kept in the
 * record when there are any, and a lesson doesn't wait for them.
 */
export const whyNotOfficial = (record: LessonRecord): string[] => {
  const missing: string[] = [];
  const teacher = approvedBy(record, 'teacher');
  if (!teacher) {
    missing.push(`no teacher approved version ${record.version}`);
  } else if (teacher.name.trim() === record.writtenBy.trim()) {
    missing.push('the teacher who approved it is the one who wrote it');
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

/** Every order the lines can be put in. */
export const everyOrder = (lines: string[]): string[][] =>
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
