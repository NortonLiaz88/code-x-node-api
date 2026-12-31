import { ActivityType } from '@prisma/client';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { Lesson } from 'src/lessons/lesson';
import { mistakeKeysOf } from 'src/lessons/lesson-record';
import { choiceOf } from './grading';
import { versionOf, whatWasSent } from './what-was-sent';

const options = {
  answer: 'a b',
  alternatives: { a: 'a b', b: 'ab', c: 'b  a', d: 'c' },
};
const ordering = {
  answer: 'a = 1\nb = 2\nprint(a + b)',
  other_answers: ['b = 2\na = 1\nprint(a + b)'],
};

describe('choiceOf', () => {
  it('is the letter of the multiple choice option whose text was sent', () => {
    expect(choiceOf('multiple_choice', 'ab', options)).toBe('b');
    expect(choiceOf('multiple_choice', ' a b ', options)).toBe('a');
  });

  it('is the letter of the code completion option with the same words', () => {
    expect(choiceOf('code_completion_exercise', 'b a', options)).toBe('c');
  });

  it('is the position of the first line out of place in code ordering', () => {
    const type = 'code_organization';

    expect(choiceOf(type, 'print(a + b)\na = 1\nb = 2', ordering)).toBe('1');
    expect(choiceOf(type, 'a = 1\nprint(a + b)\nb = 2', ordering)).toBe('2');
  });

  it("is 'right' for any right order of the lines", () => {
    const type = 'code_organization';

    expect(choiceOf(type, ordering.answer, ordering)).toBe('right');
    expect(choiceOf(type, ordering.other_answers[0], ordering)).toBe('right');
  });

  it("is 'other', never the text, for what is none of the options", () => {
    const typed = 'meu nome é Ana';

    expect(choiceOf('multiple_choice', typed, options)).toBe('other');
    expect(choiceOf('code_completion_exercise', typed, options)).toBe('other');
    expect(choiceOf('code_organization', typed, ordering)).toBe('other');
    expect(choiceOf('multiple_choice', '', options)).toBe('other');
    expect(choiceOf('multiple_choice', 'x', {})).toBe('other');
    expect(choiceOf('explanation', 'a b', options)).toBe('other');
  });

  it("is 'other' for an option under a key that is not a letter", () => {
    const lesson = { answer: 'x', alternatives: { 'Ana Souza': 'y', a: 'x' } };

    expect(choiceOf('multiple_choice', 'y', lesson)).toBe('other');
  });
});

describe('versionOf', () => {
  it("is the record's id and version", () => {
    expect(versionOf({ record: { id: 'py-V2-1', version: 3 } })).toEqual({
      recordId: 'py-V2-1',
      recordVersion: 3,
    });
  });

  it('is neither for a document without a record, or with one that is not whole', () => {
    const none = { recordId: null, recordVersion: null };

    expect(versionOf({})).toEqual(none);
    expect(versionOf({ record: { id: 'py-V2-1' } })).toEqual(none);
    expect(versionOf({ record: { id: 'py-V2-1', version: 1.5 } })).toEqual(
      none,
    );
    expect(versionOf({ record: { id: 'py-V2-1', version: 0 } })).toEqual(none);
    expect(versionOf({ record: { id: 7, version: 1 } })).toEqual(none);
    expect(versionOf({ record: { id: 'x'.repeat(65), version: 1 } })).toEqual(
      none,
    );
    expect(versionOf({ record: { id: 'two words', version: 1 } })).toEqual(
      none,
    );
  });
});

describe('whatWasSent', () => {
  it('never throws, whatever the lesson document is', () => {
    const broken = {
      get record(): never {
        throw new Error('no record');
      },
      get alternatives(): never {
        throw new Error('no options');
      },
    };

    expect(whatWasSent('multiple_choice', 'x', broken)).toEqual({
      choice: 'other',
      recordId: null,
      recordVersion: null,
    });
  });
});

// The keys answers are saved under are the ones the record lists the
// mistakes by, so a total can be read next to the mistake behind it.
describe('every seeded lesson', () => {
  const lessons = Object.values(lessonTemplates).flat() as Lesson[];
  const typeOf = (lesson: Lesson) => lesson.template_name as ActivityType;
  const ordersOf = (lines: string[]): string[][] =>
    lines.length < 2
      ? [lines]
      : lines.flatMap((line, index) =>
          ordersOf(lines.filter((_line, other) => other !== index)).map(
            (rest) => [line, ...rest],
          ),
        );

  it('saves each wrong option under the key of its mistake', () => {
    let checked = 0;
    for (const lesson of lessons) {
      if (!('alternatives' in lesson)) {
        continue;
      }
      const chosen = mistakeKeysOf(lesson).map((letter) =>
        choiceOf(typeOf(lesson), lesson.alternatives[letter], lesson),
      );
      expect({ id: lesson.record.id, chosen }).toEqual({
        id: lesson.record.id,
        chosen: Object.keys(lesson.record.mistakes).sort(),
      });
      checked += chosen.length;
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('saves the right option under its letter', () => {
    for (const lesson of lessons) {
      if ('alternatives' in lesson) {
        const letter = choiceOf(typeOf(lesson), lesson.answer, lesson);
        expect(lesson.alternatives[letter]).toBeDefined();
        expect(mistakeKeysOf(lesson)).not.toContain(letter);
      }
    }
  });

  it("saves every order of the lines under a mistake's position, or 'right'", () => {
    for (const lesson of lessons) {
      if (lesson.template_name !== 'code_organization') {
        continue;
      }
      const saved = new Set(
        ordersOf(lesson.code_lines).map((order) =>
          choiceOf('code_organization', order.join('\n'), lesson),
        ),
      );
      expect({ id: lesson.record.id, saved: [...saved].sort() }).toEqual({
        id: lesson.record.id,
        saved: [...Object.keys(lesson.record.mistakes), 'right'].sort(),
      });
    }
  });
});
