import { AnswerStore, LessonSource, SavedAnswer } from './lesson-answers.store';

/**
 * A lesson's totals are shown only when at least this many students answered
 * that version of it. With fewer, a total says too much about each of them.
 */
export const MINIMUM_STUDENTS_FOR_TOTALS = 5;

type Named = {
  recordId: string;
  version: number;
  // False for a version that is no longer the published one. Its options
  // are then only the ones somebody chose.
  current: boolean;
  course: string | null;
  type: string | null;
  question: string | null;
};

export type TooFew = Named & { tooFew: true };

export type WrongOption = {
  // The option's letter, the position of the first line out of place, or
  // 'other' for answers that were none of the lesson's options.
  option: string;
  // Students whose first try was this option.
  firstTry: number;
  // Students who chose it in any try. Each student counts once.
  anyTry: number;
};

export type Totals = Named & {
  tooFew: false;
  // Students who answered this version at least once.
  students: number;
  // Of them, those whose first try at the lesson was at this version.
  firstTries: number;
  rightFirstTry: number;
  // Students who asked to see the answer.
  answerShown: number;
  wrongOptions: WrongOption[];
};

export type LessonAnswers = {
  minimumStudents: number;
  lessons: (Totals | TooFew)[];
};

const keyOf = ({ recordId, version }: { recordId: string; version: number }) =>
  `${recordId} ${version}`;

// How many students have a row like this. A student is counted once,
// however many rows they have: an answer sent twice changes nothing.
const students = (rows: SavedAnswer[], like: (row: SavedAnswer) => boolean) =>
  new Set(rows.filter(like).map((row) => row.student)).size;

const isAnswer = (row: SavedAnswer) => !row.revealed && row.attempt !== null;
const isFirstTry = (row: SavedAnswer) => isAnswer(row) && row.attempt === 1;
const isWrong = (row: SavedAnswer) => isAnswer(row) && !row.correct;

// Letters and positions in their order, 'other' last.
const inOrder = (options: Set<string>) =>
  [...options].sort(
    (a, b) =>
      Number(a === 'other') - Number(b === 'other') ||
      a.localeCompare(b, 'en', { numeric: true }),
  );

const totalsOf = (name: Named, known: string[], rows: SavedAnswer[]) => {
  const answered = students(rows, isAnswer);
  // No number at all, not even how many there are: the totals of the other
  // versions can't be subtracted from anything to find these students.
  if (answered < MINIMUM_STUDENTS_FOR_TOTALS) {
    return { ...name, tooFew: true as const };
  }
  const chosen = rows.filter(isWrong).map((row) => row.choice ?? 'other');
  return {
    ...name,
    tooFew: false as const,
    students: answered,
    firstTries: students(rows, isFirstTry),
    rightFirstTry: students(rows, (row) => isFirstTry(row) && row.correct),
    answerShown: students(rows, (row) => row.revealed),
    wrongOptions: inOrder(new Set([...known, ...chosen])).map((option) => {
      const thisOne = (row: SavedAnswer) =>
        isWrong(row) && (row.choice ?? 'other') === option;
      return {
        option,
        firstTry: students(rows, (row) => isFirstTry(row) && thisOne(row)),
        anyTry: students(rows, thisOne),
      };
    }),
  };
};

export class LessonAnswersService {
  constructor(
    private readonly store: AnswerStore,
    private readonly source: LessonSource,
  ) {}

  /**
   * For each lesson and version, how many students answered, got it right
   * the first time, chose each wrong option and asked to see the answer.
   * Totals only: nothing here is about one student, there is no filter by
   * date or by group, and no sum over versions.
   */
  async totals(): Promise<LessonAnswers> {
    const [lessons, answers] = await Promise.all([
      this.source.lessons(),
      this.store.answers(),
    ]);
    const rowsOf = new Map<string, SavedAnswer[]>();
    for (const answer of answers) {
      const key = keyOf(answer);
      rowsOf.set(key, [...(rowsOf.get(key) ?? []), answer]);
    }

    const result: (Totals | TooFew)[] = [];
    const add = (name: Named, known: string[]) => {
      result.push(totalsOf(name, known, rowsOf.get(keyOf(name)) ?? []));
      rowsOf.delete(keyOf(name));
    };
    const earlierVersionsOf = (recordId: string) =>
      [...rowsOf.values()]
        .map((rows) => rows[0])
        .filter((row) => row.recordId === recordId)
        .sort((a, b) => b.version - a.version);

    // The published lessons in the order of the path, each followed by its
    // earlier versions. Then the lessons that are no longer anywhere.
    for (const { options, ...lesson } of lessons) {
      add({ ...lesson, current: true }, options);
      for (const { version } of earlierVersionsOf(lesson.recordId)) {
        add({ ...lesson, version, current: false }, []);
      }
    }
    const gone = [...rowsOf.values()]
      .map(([{ recordId, version }]) => ({ recordId, version }))
      .sort(
        (a, b) => a.recordId.localeCompare(b.recordId) || b.version - a.version,
      );
    for (const lesson of gone) {
      add(
        { ...lesson, current: false, course: null, type: null, question: null },
        [],
      );
    }
    return { minimumStudents: MINIMUM_STUDENTS_FOR_TOTALS, lessons: result };
  }
}
