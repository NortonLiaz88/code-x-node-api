import { ActivityType } from '@prisma/client';
import { execFileSync } from 'child_process';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import {
  GradedLesson,
  explanationFor,
  firstLineOutOfPlace,
  isRightAnswer,
} from './grading';

type Step = {
  title: string;
  text: string;
  code?: string;
  output?: string;
  variables?: { name: string; value: string }[];
  error?: string;
};

type SeededLesson = GradedLesson & {
  template_name: ActivityType;
  question: string;
  level: string;
  topic?: string;
  code?: string;
  options_are_output?: boolean;
  code_lines?: string[];
  expected_output?: string;
  steps?: Step[];
};

const everyLesson = Object.values(
  lessonTemplates,
).flat() as unknown[] as SeededLesson[];
const ofKind = (kind: ActivityType) =>
  everyLesson.filter((lesson) => lesson.template_name === kind);
// The lessons answered by choosing one of four options.
const lessons = everyLesson.filter((lesson) => lesson.alternatives);
const named = (found: SeededLesson[]) =>
  found.map((lesson) => [lesson.question, lesson] as const);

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

// -I keeps Python from loading anything from the folder the test runs in.
const python = (program: string, input: string) =>
  JSON.parse(
    execFileSync('python3', ['-I', '-c', program], {
      input,
      encoding: 'utf8',
      timeout: 20_000,
    }),
  );

const programOf = (code: string) =>
  code.match(/^```python\n([\s\S]+)\n```$/)?.[1];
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
  runs.each(programs.map(({ lesson }) => [lesson.question, lesson]))(
    'print exactly the right option: %s',
    (_question, lesson) => {
      const printed = execFileSync(
        'python3',
        ['-I', '-c', programOf(lesson.code)],
        {
          encoding: 'utf8',
          timeout: 10_000,
        },
      );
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

// Runs a step's program and reports what it printed, the variables it left,
// in the order they were created, as repr shows them, and, when it stopped
// with an error, the last line of the message Python writes.
const RUN_STEP = `
import contextlib, io, json, sys, traceback
scope = {}
screen = io.StringIO()
error = None
with contextlib.redirect_stdout(screen):
    try:
        exec(compile(sys.stdin.read(), "step", "exec"), scope)
    except Exception as stopped:
        error = traceback.format_exception_only(type(stopped), stopped)[-1].strip()
variables = [
    {"name": name, "value": repr(value)}
    for name, value in scope.items()
    if name != "__builtins__"
]
json.dump(
    {"printed": screen.getvalue(), "variables": variables, "error": error},
    sys.stdout,
)
`;

describe('explanations to read', () => {
  const explanations = ofKind('explanation');
  const steps = explanations.flatMap((lesson) =>
    lesson.steps.map(
      (step, index) => [`${lesson.question}, ${index + 1}`, step] as const,
    ),
  );

  it('have 2 to 4 steps, each with a short title and a short calm text', () => {
    expect(explanations.length).toBeGreaterThan(0);
    for (const lesson of explanations) {
      expect(lesson.steps.length).toBeGreaterThanOrEqual(2);
      expect(lesson.steps.length).toBeLessThanOrEqual(4);
      expect(lesson).not.toHaveProperty('answer');
    }
    for (const [, { title, text }] of steps) {
      expect(title).toMatch(/^\S[^\n]{0,39}$/);
      expect(text.trim()).toBe(text);
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(`${title} ${text}`).not.toMatch(/errad/i);
      // Backticks around code are the only markdown the app draws here.
      // Inside them a sign such as * is code.
      expect(text.replace(/`[^`]*`/g, '')).not.toMatch(/[*#\n]|\]\(/);
      expect(text.split('`').length % 2).toBe(1);
    }
  });

  it('give what a program shows and leaves only for a step with a program', () => {
    for (const [, step] of steps) {
      if (step.code === undefined) {
        expect(step).not.toHaveProperty('output');
        expect(step).not.toHaveProperty('variables');
        expect(step).not.toHaveProperty('error');
      } else {
        expect(programOf(step.code)).toEqual(expect.any(String));
      }
      // A program that prints nothing has no output at all, not an empty one.
      expect(step.output).not.toBe('');
      expect(step.output?.endsWith('\n')).not.toBe(true);
      // A program that stopped has no final state to show.
      if (step.error !== undefined) {
        expect(step).not.toHaveProperty('variables');
        expect(step.error).toMatch(/^[A-Z][A-Za-z]+Error: \S[^\n]*$/);
      }
    }
  });

  runs.each(steps.filter(([, step]) => step.code))(
    'show what the program really prints, leaves and stops with: %s',
    (_name, step) => {
      const ran = python(RUN_STEP, programOf(step.code));

      expect(ran.printed).toBe(step.output ? `${step.output}\n` : '');
      // It stops with exactly this error, or, without one, it doesn't stop.
      expect(ran.error).toBe(step.error ?? null);
      if (step.variables) {
        expect(ran.variables).toEqual(step.variables);
      }
    },
  );
});

// Runs every different order of the lines, each from nothing. A program that
// is still running after LIMIT lines counts as failed, so an endless loop
// can't hold the test.
const RUN_EVERY_ORDER = `
import contextlib, io, itertools, json, sys
LIMIT = 10000

class TooLong(Exception):
    pass

def run(program):
    steps = 0
    def count(frame, event, arg):
        nonlocal steps
        steps += 1
        if steps > LIMIT:
            raise TooLong()
        return count
    screen = io.StringIO()
    try:
        code = compile(program, "program", "exec")
        with contextlib.redirect_stdout(screen):
            sys.settrace(count)
            try:
                exec(code, {})
            finally:
                sys.settrace(None)
    except BaseException as error:
        return {"failed": type(error).__name__}
    return {"printed": screen.getvalue()}

orders = sorted(set(itertools.permutations(json.load(sys.stdin))))
programs = ["\\n".join(order) for order in orders]
json.dump([{"program": p, **run(p)} for p in programs], sys.stdout)
`;

describe('code ordering lessons', () => {
  const orderings = ofKind('code_organization');
  const isRight = (lesson: SeededLesson, program: string) =>
    isRightAnswer(
      'code_organization',
      program,
      lesson.answer,
      lesson.other_answers,
    );
  const rightOrders = (lesson: SeededLesson) =>
    [lesson.answer, ...(lesson.other_answers ?? [])].map((order) =>
      order.split('\n'),
    );
  const everyOrder = (lines: string[]): string[][] =>
    lines.length < 2
      ? [lines]
      : lines.flatMap((line, index) =>
          everyOrder(lines.filter((_line, other) => other !== index)).map(
            (rest) => [line, ...rest],
          ),
        );

  it.each(named(orderings))(
    'give the lines of the finished program, out of order: %s',
    (_question, lesson) => {
      const { code_lines: lines } = lesson;

      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(6);
      for (const line of lines) {
        expect(line).toMatch(/^[^\n]*\S$/);
      }
      for (const order of rightOrders(lesson)) {
        expect([...order].sort()).toEqual([...lines].sort());
      }
      expect(isRight(lesson, lines.join('\n'))).toBe(false);
      expect(lesson.expected_output.length).toBeGreaterThan(0);
      expect(lesson.expected_output.endsWith('\n')).toBe(false);
      expect(lesson).not.toHaveProperty('alternatives');
    },
  );

  runs.each(named(orderings))(
    'call right exactly the orders that show the expected output: %s',
    (_question, lesson) => {
      const ran: { program: string; printed?: string; failed?: string }[] =
        python(RUN_EVERY_ORDER, JSON.stringify(lesson.code_lines));
      const showsIt = ({ printed }: { printed?: string }) =>
        printed === `${lesson.expected_output}\n`;

      expect(new Set(ran.map(({ program }) => program)).size).toBe(
        new Set(everyOrder(lesson.code_lines).map((o) => o.join('\n'))).size,
      );
      // No student with a program that works is told it doesn't.
      expect(
        ran
          .filter(showsIt)
          .map(({ program }) => program)
          .sort(),
      ).toEqual(
        rightOrders(lesson)
          .map((order) => order.join('\n'))
          .sort(),
      );
      for (const order of ran) {
        expect({ ...order, right: isRight(lesson, order.program) }).toEqual({
          ...order,
          right: showsIt(order),
        });
      }
    },
  );

  it.each(named(orderings))(
    'explain every first line that can be out of place: %s',
    (_question, lesson) => {
      const reachable = new Set<number>();
      for (const order of everyOrder(lesson.code_lines)) {
        const sent = order.join('\n');
        const position = firstLineOutOfPlace(sent, lesson);
        const explanation = explanationFor('code_organization', sent, lesson);
        if (isRight(lesson, sent)) {
          expect(explanation).toBeUndefined();
          continue;
        }
        reachable.add(position);
        expect(explanation).toBe(lesson.explanations[position]);
        expect(explanation.length).toBeLessThanOrEqual(160);
        expect(explanation).not.toMatch(/errad/i);
        // It says what is missing, without giving the line that goes there.
        for (const right of rightOrders(lesson)) {
          expect(explanation).not.toContain(right[position - 1].trim());
        }
      }

      expect(Object.keys(lesson.explanations).sort()).toEqual(
        [...reachable].map(String).sort(),
      );
      expect(Math.max(...reachable)).toBeLessThan(lesson.code_lines.length);
    },
  );
});

it('has both new kinds of lesson for the Python beginner course', () => {
  for (const kind of ['explanation', 'code_organization'] as const) {
    expect(
      ofKind(kind).filter(({ level }) => level === 'beginner').length,
    ).toBeGreaterThanOrEqual(2);
    expect(lessonTemplates.python).toEqual(
      expect.arrayContaining(ofKind(kind)),
    );
  }
});

it('finds every seeded lesson by its own question', () => {
  const keys = everyLesson.map((l) => `${l.template_name} ${l.question}`);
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
