import { ActivityType } from '@prisma/client';
import { execFileSync } from 'child_process';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import { GradedLesson, explanationFor, isRightAnswer } from './grading';

type SeededLesson = GradedLesson & {
  template_name: ActivityType;
  question: string;
  level: string;
  topic?: string;
  code?: string;
  options_are_output?: boolean;
};

const lessons = Object.values(
  lessonTemplates,
).flat() as unknown[] as SeededLesson[];
const asWord = (text: string) => {
  const literal = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${literal}($|[^\\p{L}\\p{N}])`, 'u');
};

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

// "What does this code show?" lessons: the right option must be what the
// program really prints, so the test runs it.
describe('programs whose output is the answer', () => {
  const programs = Object.entries(lessonTemplates).flatMap(
    ([language, templates]) =>
      (templates as unknown[] as SeededLesson[])
        .filter((lesson) => lesson.options_are_output)
        .map((lesson) => ({ language, lesson })),
  );
  const hasPython = (() => {
    try {
      execFileSync('python3', ['--version']);
      return true;
    } catch {
      return false;
    }
  })();
  // GitHub's machines have Python. A developer without it skips these.
  const runs = hasPython || process.env.CI ? it : it.skip;

  runs.each(programs.map(({ lesson }) => [lesson.question, lesson]))(
    'print exactly the right option: %s',
    (_question, lesson) => {
      const program = lesson.code.match(/^```python\n([\s\S]+)\n```$/)[1];
      const printed = execFileSync('python3', ['-I', '-c', program], {
        encoding: 'utf8',
        timeout: 10_000,
      });
      expect(printed).toBe(`${lesson.answer}\n`);
    },
  );

  it('are all in Python, the one language the test can run', () => {
    expect(programs.length).toBeGreaterThan(0);
    expect(new Set(programs.map(({ language }) => language))).toEqual(
      new Set(['python']),
    );
  });

  it('offer four different screens', () => {
    for (const { lesson } of programs) {
      const screens = Object.values(lesson.alternatives);
      expect(new Set(screens).size).toBe(4);
      // A line of up to 13 characters fits a small screen on the phone.
      const longest = Math.max(
        ...screens.flatMap((screen) => screen.split('\n')).map((l) => l.length),
      );
      expect(longest).toBeLessThanOrEqual(13);
    }
  });
});

it('finds every seeded lesson by its own question', () => {
  const keys = lessons.map((l) => `${l.template_name} ${l.question}`);
  expect(new Set(keys).size).toBe(keys.length);
});

// The app starts a section of the path each time the topic changes, and
// translates these names.
it('keeps the lessons of a topic together in each course', () => {
  for (const templates of Object.values(lessonTemplates)) {
    const courses = new Map<string, string[]>();
    for (const { level, topic } of templates as unknown as SeededLesson[]) {
      expect(topic).toEqual(expect.any(String));
      courses.set(level, [...(courses.get(level) ?? []), topic]);
    }
    for (const topics of courses.values()) {
      const sections = topics.filter((topic, i) => topic !== topics[i - 1]);
      expect(new Set(sections).size).toBe(sections.length);
    }
  }
});
