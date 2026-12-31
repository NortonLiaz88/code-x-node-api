import { AnswerStore, LessonSource, SavedAnswer } from './lesson-answers.store';
import { MINIMUM_STUDENTS_FOR_TOTALS } from './minimum-students';

export { MINIMUM_STUDENTS_FOR_TOTALS };

type Named = {
  recordId: string;
  version: number;
  // False for a version that is no longer the published one, and for a
  // lesson taken out of the path. The options of an earlier version are
  // only the ones somebody chose.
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
  // Students who answered this version, in whole groups of the minimum:
  // the sixth to the ninth are counted when the tenth answers.
  students: number;
  // Of them, those who had never tried the lesson, at any version.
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

// The rows of the students of whole groups, in the order each student
// first answered: the sixth to the ninth wait for the tenth. So a total
// never grows by one student, which would show what that student did.
const wholeGroups = (saved: SavedAnswer[]) => {
  const answered = new Set(saved.filter(isAnswer).map((row) => row.student));
  const counted = answered.size - (answered.size % MINIMUM_STUDENTS_FOR_TOTALS);
  const students = new Set([...answered].slice(0, counted));
  return { counted, rows: saved.filter((row) => students.has(row.student)) };
};

const totalsOf = (name: Named, known: string[], saved: SavedAnswer[]) => {
  const { counted: answered, rows } = wholeGroups(saved);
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
      const rows = rowsOf.get(key);
      if (rows) rows.push(answer);
      else rowsOf.set(key, [answer]);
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
    for (const { options, published, ...lesson } of lessons) {
      add({ ...lesson, current: published }, options);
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
