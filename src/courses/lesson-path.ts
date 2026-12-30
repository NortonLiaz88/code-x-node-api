import { Activity, UserActivity } from '@prisma/client';

type Answer = Pick<UserActivity, 'activityId' | 'correct' | 'revealed'>;

/**
 * The course's lessons with the student's state in each one. A lesson is
 * finished once it was answered right or its answer was shown, and opens the
 * next one. A wrong answer leaves it open to try again. `revealed` says the
 * answer was shown and the student has not got it right since. The answers
 * must come oldest first.
 */
export const lessonPath = (lessons: Activity[], answers: Answer[]) => {
  // Lesson id -> whether what finished it last was the answer being shown.
  const finished = new Map<number, boolean>();
  for (const answer of answers) {
    if (answer.correct || answer.revealed) {
      finished.set(answer.activityId, !answer.correct);
    }
  }
  return lessons.map((lesson, index) => ({
    ...lesson,
    finished: finished.has(lesson.id),
    revealed: finished.get(lesson.id) === true,
    enabled:
      index === 0 ||
      finished.has(lesson.id) ||
      finished.has(lessons[index - 1].id),
  }));
};
