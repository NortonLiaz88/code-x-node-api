import { ActivityType } from '@prisma/client';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { GradedLesson, explanationFor, isRightAnswer } from './grading';

type SeededLesson = GradedLesson & {
  template_name: ActivityType;
  question: string;
};

const lessons = Object.values(
  lessonTemplates,
).flat() as unknown[] as SeededLesson[];
const asWord = (text: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${text}($|[^\\p{L}\\p{N}])`, 'u');

describe('seeded lessons', () => {
  it.each(lessons.map((lesson) => [lesson.question, lesson]))(
    'explains every wrong option and never the right one: %s',
    (_question, lesson) => {
      const options = Object.entries(lesson.alternatives);
      const right = options.filter(([, text]) =>
        isRightAnswer(lesson.template_name, text, lesson.answer),
      );

      expect(right).toHaveLength(1);
      expect(Object.keys(lesson.explanations ?? {}).sort()).toEqual(
        options
          .map(([letter]) => letter)
          .filter((letter) => letter !== right[0][0])
          .sort(),
      );
      for (const [letter, text] of options) {
        const explanation = explanationFor(lesson.template_name, text, lesson);
        expect({ letter, explained: !!explanation }).toEqual({
          letter,
          explained: letter !== right[0][0],
        });
      }
    },
  );

  it('explains calmly, without naming the right option', () => {
    for (const lesson of lessons) {
      for (const explanation of Object.values(lesson.explanations ?? {})) {
        expect(explanation).not.toMatch(/errad/i);
        expect(explanation).not.toMatch(asWord(lesson.answer));
        expect(explanation.length).toBeLessThanOrEqual(160);
      }
    }
  });
});
