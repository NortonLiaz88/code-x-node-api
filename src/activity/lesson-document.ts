/** What the lesson sync reads from a lesson document in MongoDB. */
export type LessonDocument = {
  _id: { toString(): string };
  question?: unknown;
  level?: unknown;
  // Where the lesson comes in its course's path. Optional.
  position?: unknown;
};

/** The lesson's place in the path, or null when the document gives none. */
export const positionOf = (lesson: LessonDocument): number | null =>
  Number.isInteger(lesson.position) ? (lesson.position as number) : null;

/** The lesson's title, or null when the document has no usable one. */
export const questionOf = (lesson: LessonDocument): string | null =>
  typeof lesson.question === 'string' && lesson.question.trim()
    ? lesson.question
    : null;
