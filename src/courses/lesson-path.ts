import { Activity, UserActivity } from '@prisma/client';

/**
 * The course's lessons with the student's state in each one. A lesson is
 * finished once it was answered right, and opens the next one. A wrong
 * answer leaves it open to try again.
 */
export const lessonPath = (
  lessons: Activity[],
  answers: Pick<UserActivity, 'activityId' | 'correct'>[],
) => {
  const finished = new Set(
    answers.filter((answer) => answer.correct).map((a) => a.activityId),
  );
  return lessons.map((lesson, index) => ({
    ...lesson,
    finished: finished.has(lesson.id),
    enabled:
      index === 0 ||
      finished.has(lesson.id) ||
      finished.has(lessons[index - 1].id),
  }));
};
