// The shape of a lesson as it is written in prisma/seed/lesson-templates.ts:
// what the student gets, and the record of why it is like that.

/** The steps of a unit, in the order of the course map. */
export const LESSON_STEPS = [
  'explain',
  'predict',
  'investigate',
  'complete',
  'order',
  'look-back',
] as const;
export type LessonStep = (typeof LESSON_STEPS)[number];

export const LESSON_STATUSES = [
  'draft',
  'reviewed',
  'official',
  'withdrawn',
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const REVIEW_ROLES = ['teacher', 'accessibility', 'student'] as const;

export type Review = {
  role: (typeof REVIEW_ROLES)[number];
  // A student may review without being named. An approval that makes a
  // lesson official needs the name.
  name?: string;
  // YYYY-MM-DD
  date: string;
  // The version of the lesson that was reviewed.
  version: number;
  approved: boolean;
};

export type LessonRecord = {
  // Never changes, also when the question does: it is how a published lesson
  // is found again.
  id: string;
  // From the course map (prisma/seed/lesson-objectives.ts), or null for a
  // lesson of a course that has no map yet.
  objective: string | null;
  step: LessonStep;
  curriculum: string[];
  reading: string[];
  // The mistake behind each wrong option, by its letter; in code ordering,
  // by the position of the first line out of place. 'progmiscon:Name',
  // 'usp:P_V5', 'sorva:9', 'teacher:<name>', or 'unconfirmed' while it has
  // no source. Only a source that describes this same mistake counts.
  mistakes: Record<string, string>;
  writtenBy: string;
  reviews: Review[];
  trial?: { date: string; note: string };
  status: LessonStatus;
  // Goes up by one whenever the question, the code, an option or an
  // explanation changes. Reviews of an earlier version no longer count.
  version: number;
};

type Options = Record<'a' | 'b' | 'c' | 'd', string>;

type Common = {
  level: 'beginner' | 'intermediate' | 'advanced';
  topic: string;
  question: string;
  record: LessonRecord;
};

export type MultipleChoiceLesson = Common & {
  template_name: 'multiple_choice';
  code?: string;
  options_are_output?: boolean;
  // The program stops with an error: the last line of its message, exactly
  // as Python writes it. For the tests, never for the student: it can tell
  // which option is right.
  expected_error?: string;
  answer: string;
  alternatives: Options;
  explanations: Partial<Options>;
};

export type CodeCompletionLesson = Common & {
  template_name: 'code_completion_exercise';
  code: string;
  answer: string;
  alternatives: Options;
  explanations: Partial<Options>;
};

export type CodeOrderingLesson = Common & {
  template_name: 'code_organization';
  code_lines: string[];
  answer: string;
  other_answers?: string[];
  expected_output: string;
  explanations: Record<string, string>;
};

export type ExplanationStep = {
  title: string;
  text: string;
  code?: string;
  output?: string;
  variables?: { name: string; value: string }[];
  // The program stops with an error: the last line of its message, exactly
  // as Python writes it. `output` is then what it printed before stopping.
  error?: string;
};

export type ExplanationLesson = Common & {
  template_name: 'explanation';
  steps: ExplanationStep[];
};

export type Lesson =
  | MultipleChoiceLesson
  | CodeCompletionLesson
  | CodeOrderingLesson
  | ExplanationLesson;
