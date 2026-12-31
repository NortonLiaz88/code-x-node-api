import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { withPositions } from '../../prisma/seed/lesson-order';
import { positionOf, questionOf, topicOf } from './lesson-document';

describe('positionOf', () => {
  it('reads a whole number, and nothing else, as a position', () => {
    const positions = [1, 0, 2.5, '3', null, undefined].map((position) =>
      positionOf({ _id: 'a', position }),
    );

    expect(positions).toEqual([1, 0, null, null, null, null]);
  });
});

describe('questionOf', () => {
  it('needs a text that is not blank', () => {
    const questions = ['2 * 3?', '  ', 7, undefined].map((question) =>
      questionOf({ _id: 'a', question }),
    );

    expect(questions).toEqual(['2 * 3?', null, null, null]);
  });
});

describe('topicOf', () => {
  it('reads a text, without the spaces around it, or nothing', () => {
    const topics = [' Recursion ', '', 7, null, undefined].map((topic) =>
      topicOf({ _id: 'a', topic }),
    );

    expect(topics).toEqual(['Recursion', null, null, null, null]);
  });
});

describe('withPositions', () => {
  it('numbers the seeded lessons in the order they are written', () => {
    for (const templates of Object.values(lessonTemplates)) {
      const seeded = withPositions(templates);

      expect(seeded.map(({ question }) => question)).toEqual(
        templates.map(({ question }) => question),
      );
      expect(seeded.map(({ position }) => position)).toEqual(
        templates.map((_template, index) => index + 1),
      );
      expect(positionOf({ _id: 'a', ...seeded[0] })).toBe(1);
    }
  });
});
