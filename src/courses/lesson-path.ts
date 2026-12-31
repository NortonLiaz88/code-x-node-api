import { Activity, ActivityType, UserActivity } from '@prisma/client';

type Answer = Pick<UserActivity, 'activityId' | 'correct' | 'revealed'>;

/**
 * The course's lessons with the student's state in each one. A lesson is
 * finished once it was answered right or its answer was shown, and opens the
 * next one. A wrong answer leaves it open to try again. An explanation is
 * finished once it was read. `revealed` says the answer was shown and the
 * student has not got it right since. The answers must come oldest first.
 *
 * A finished lesson stays open whatever comes before it, so a lesson added
 * to the path later doesn't lock the ones a student had already done.
 */
export const lessonPath = (lessons: Activity[], answers: Answer[]) => {
  // An explanation can't be answered: its only rows say it was read.
  const explanations = new Set(
    lessons
      .filter(({ type }) => type === ActivityType.explanation)
      .map(({ id }) => id),
  );
  // Lesson id -> whether what finished it last was the answer being shown.
  const finished = new Map<number, boolean>();
  for (const answer of answers) {
    if (
      answer.correct ||
      answer.revealed ||
      explanations.has(answer.activityId)
    ) {
      finished.set(answer.activityId, answer.revealed === true);
    }
  }
  // Every lesson here is published: the app has no use for the mark.
  return lessons.map(({ published: _published, ...lesson }, index) => ({
    ...lesson,
    finished: finished.has(lesson.id),
    revealed: finished.get(lesson.id) === true,
    enabled:
      index === 0 ||
      finished.has(lesson.id) ||
      finished.has(lessons[index - 1].id),
  }));
};
