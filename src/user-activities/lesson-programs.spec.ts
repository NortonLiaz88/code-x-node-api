import { execFileSync } from 'child_process';
import { lessonObjectives } from '../../prisma/seed/lesson-objectives';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import {
  CodeCompletionLesson,
  Lesson,
  MultipleChoiceLesson,
} from 'src/lessons/lesson';
import { isRightAnswer } from './grading';

// What the lessons say about Python and about themselves, checked by running
// every program they have and by reading the code as Python reads it.

const lessons = lessonTemplates.python;
// The units of the course map that are written, in the order of the path.
const UNITS = ['On the Screen', 'Values and Operations', 'Variables'];
const unitOf = ({ topic }: Lesson) => UNITS.indexOf(topic) + 1;
const inUnits = lessons.filter((lesson) => unitOf(lesson) > 0);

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
const python = (program: string, input: unknown) =>
  JSON.parse(
    execFileSync('python3', ['-I', '-c', program], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      timeout: 60_000,
    }),
  );

type Ran = { printed: string; error: string | null };

// Runs each program from nothing and reports what it printed and, when it
// stopped with an error, the last line of the message Python writes. A
// program still running after LIMIT lines counts as stopped.
const RUN_ALL = `
import contextlib, io, json, sys, traceback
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
    error = None
    with contextlib.redirect_stdout(screen):
        try:
            code = compile(program, "program", "exec")
            sys.settrace(count)
            try:
                exec(code, {})
            finally:
                sys.settrace(None)
        except BaseException as stopped:
            error = traceback.format_exception_only(type(stopped), stopped)[-1].strip()
    return {"printed": screen.getvalue(), "error": error}

json.dump([run(program) for program in json.load(sys.stdin)], sys.stdout)
`;
const runAll = (programs: string[]): Ran[] => python(RUN_ALL, programs);

const programOf = (code: string) =>
  code.match(/^```python\n([\s\S]+)\n```$/)?.[1];

type WithOptions = MultipleChoiceLesson | CodeCompletionLesson;
const hasOptions = (lesson: Lesson): lesson is WithOptions =>
  'alternatives' in lesson;
const rightLetter = (lesson: WithOptions) =>
  Object.entries(lesson.alternatives).find(([, text]) =>
    isRightAnswer(lesson.template_name, text, lesson.answer),
  )[0];
const completions = lessons.filter(
  (lesson): lesson is CodeCompletionLesson =>
    lesson.template_name === 'code_completion_exercise',
);
const filled = (lesson: CodeCompletionLesson, words: string) => {
  expect(lesson.code.split('____')).toHaveLength(2);
  return programOf(lesson.code).replace('____', words);
};
const finished = (lesson: CodeCompletionLesson) =>
  filled(lesson, lesson.alternatives[rightLetter(lesson)]);

// "Which of these lines shows ...?": every option is a one-line program.
const optionsAreLines = (lesson: Lesson): lesson is MultipleChoiceLesson =>
  lesson.template_name === 'multiple_choice' &&
  !lesson.code &&
  lesson.answer.startsWith('print(');

const named = <T extends Lesson>(found: T[]) =>
  found.map((lesson) => [lesson.record.id, lesson] as const);

describe('the programs of the lessons', () => {
  const withProgram = lessons.filter(
    (lesson): lesson is MultipleChoiceLesson =>
      lesson.template_name === 'multiple_choice' && !!lesson.code,
  );

  it('have the error a program stops with only where a program is asked about', () => {
    for (const lesson of lessons) {
      if ('expected_error' in lesson) {
        expect(lesson.template_name).toBe('multiple_choice');
        expect(lesson.code).toEqual(expect.any(String));
        // Its options are not screens: a program that stops shows no answer.
        expect(lesson.options_are_output).toBeUndefined();
        expect(lesson.expected_error).toMatch(/^[A-Z][A-Za-z]+Error: \S/);
      }
    }
  });

  runs.each(named(withProgram))(
    'run, and stop with an error only when the lesson says which: %s',
    (_id, lesson) => {
      const [ran] = runAll([programOf(lesson.code)]);

      expect(ran.error).toBe(lesson.expected_error ?? null);
      if (lesson.options_are_output) {
        expect(ran.printed).toBe(`${lesson.answer}\n`);
      }
    },
  );

  runs.each(named(lessons.filter(optionsAreLines)))(
    'show what is asked only in the right line: %s',
    (_id, lesson) => {
      const letters = Object.keys(lesson.alternatives);
      const ran = runAll(letters.map((letter) => lesson.alternatives[letter]));
      const right = ran[letters.indexOf(rightLetter(lesson))];

      expect(right.error).toBeNull();
      expect(right.printed).not.toBe('');
      for (const [index, letter] of letters.entries()) {
        const same = !ran[index].error && ran[index].printed === right.printed;
        expect({ letter, same }).toEqual({
          letter,
          same: letter === rightLetter(lesson),
        });
      }
    },
  );

  // "Which name does Python accept?": the right one, and only it, can be
  // given a value.
  runs.each(
    named(
      lessons.filter(
        (lesson): lesson is WithOptions =>
          hasOptions(lesson) && lesson.record.objective === 'V4',
      ),
    ),
  )('accept only the right name: %s', (_id, lesson) => {
    const letters = Object.keys(lesson.alternatives);
    const ran = runAll(
      letters.map((letter) => `${lesson.alternatives[letter]} = 1`),
    );

    expect(letters.filter((_letter, index) => !ran[index].error)).toEqual([
      rightLetter(lesson),
    ]);
  });
});

// The app builds the answer from a bank with every word of every option
// (code-x, src/modules/Activity/utils/word-bank.ts), and grading ignores
// spaces.
describe('code completion lessons', () => {
  const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
  const bankOf = (lesson: CodeCompletionLesson) => {
    const copies = new Map<string, number>();
    for (const option of Object.values(lesson.alternatives)) {
      const used = new Map<string, number>();
      for (const word of wordsOf(option)) {
        used.set(word, (used.get(word) ?? 0) + 1);
        copies.set(word, Math.max(copies.get(word) ?? 0, used.get(word)));
      }
    }
    return [...copies].flatMap(([word, count]) => Array(count).fill(word));
  };
  // Every row of up to `length` words of the bank, each copy used once.
  const rowsOf = (bank: string[], length: number): string[][] =>
    length === 0
      ? [[]]
      : [
          [],
          ...bank.flatMap((word, index) =>
            rowsOf(
              bank.filter((_word, other) => other !== index),
              length - 1,
            ).map((rest) => [word, ...rest]),
          ),
        ];
  const MOST_WORDS = 4;
  const answersOf = (lesson: CodeCompletionLesson) => {
    const longest = Math.max(
      ...Object.values(lesson.alternatives).map((o) => wordsOf(o).length),
    );
    // The app lets a student put more words in the blank than the answer
    // has: with + and *, `6 * + 2` also shows 12.
    const rows = rowsOf(bankOf(lesson), Math.max(longest, MOST_WORDS)).filter(
      (row) => row.length,
    );
    return [...new Set(rows.map((row) => row.join(' ')))];
  };
  // The point of these is whether Python accepts the line, so the finished
  // program has nothing to show.
  const SHOWS_NOTHING = ['py-V4-3'];

  it.each(named(completions))(
    'have one blank, and options that are one word each or built from the bank: %s',
    (_id, lesson) => {
      expect(Object.keys(lesson.alternatives)).toEqual(['a', 'b', 'c', 'd']);
      expect(new Set(Object.values(lesson.alternatives)).size).toBe(4);
      // Grading ignores spaces: no two options may differ only by them.
      expect(
        new Set(
          Object.values(lesson.alternatives).map((o) => o.replace(/\s/g, '')),
        ).size,
      ).toBe(4);
      expect(answersOf(lesson).length).toBeLessThanOrEqual(2000);
    },
  );

  runs.each(named(completions))(
    'finish as a program that runs: %s',
    (_id, lesson) => {
      const [ran] = runAll([finished(lesson)]);

      expect(ran.error).toBeNull();
      expect(ran.printed === '').toBe(SHOWS_NOTHING.includes(lesson.record.id));
    },
  );

  runs.each(named(completions))(
    'grade as right exactly the words that finish the program: %s',
    (_id, lesson) => {
      const answers = answersOf(lesson);
      const ran = runAll(answers.map((words) => filled(lesson, words)));
      const [right] = runAll([finished(lesson)]);
      const ownWords = wordsOf(lesson.alternatives[rightLetter(lesson)]);

      for (const [index, words] of answers.entries()) {
        const graded = isRightAnswer(
          lesson.template_name,
          words,
          lesson.answer,
        );
        // No other words spell the answer by accident.
        if (graded) {
          expect(wordsOf(words)).toEqual(ownWords);
        }
        // And no other words make a program that does the same.
        const works = !ran[index].error && ran[index].printed === right.printed;
        expect({ words, graded }).toEqual({ words, graded: works });
      }
    },
  );
});

// Reads code as Python does, without running it: the names, the signs and
// the kinds of value in it. Code that Python can't read to the end, as some
// wrong options are, gives what was read until there.
const READ_ALL = `
import builtins, io, json, keyword, sys, tokenize

def read(source):
    found = {"names": [], "known": [], "signs": [], "values": [], "comment": False}
    def add(key, value):
        if value not in found[key]:
            found[key].append(value)
    try:
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            kind, text = tokenize.tok_name[token.type], token.string
            if kind == "NAME":
                known = keyword.iskeyword(text) or hasattr(builtins, text)
                add("known" if known else "names", text)
            elif kind == "OP":
                add("signs", text)
            elif kind == "NUMBER":
                add("values", "decimal" if "." in text else "whole" if text.isdigit() else "other number")
            elif kind == "STRING":
                plain = text.startswith('"') and text.endswith('"') and "\\\\" not in text and not text.startswith('"""')
                add("values", "text" if plain else "other text")
            elif kind == "COMMENT":
                found["comment"] = True
            elif kind.startswith("FSTRING"):
                add("values", "other text")
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass
    return found

json.dump([read(source) for source in json.load(sys.stdin)], sys.stdout)
`;
type Read = {
  names: string[];
  known: string[];
  signs: string[];
  values: string[];
  comment: boolean;
};

describe('units 1 to 3', () => {
  // What a program may use, by the unit that teaches it. A unit may use
  // everything of the units before it.
  const TAUGHT = [
    { known: ['print'], signs: ['(', ')', ','], values: ['text', 'whole'] },
    { known: [], signs: ['+', '-', '*', '/'], values: ['decimal'] },
    // `class` is the reserved word that the lessons about names show.
    { known: ['class'], signs: ['='], values: [] },
  ];
  const taughtUntil = (unit: number, what: 'known' | 'signs' | 'values') =>
    TAUGHT.slice(0, unit).flatMap((taught) => taught[what]);
  // Never before unit 4, in a right program or in a wrong option.
  const LATER = [
    ...['str', 'int', 'float', 'type', 'input', 'len', 'range'],
    ...['if', 'elif', 'else', 'for', 'while', 'def', 'import', 'return'],
    ...['True', 'False', 'None', 'and', 'or', 'not', 'in'],
    ...['//', '%', '**', '+=', '-=', '*=', '/=', '==', '!=', '<', '>'],
    ...['<=', '>=', '[', ']', '{', '}', ':', ';'],
  ];

  // The programs that work: of the steps, of the questions, finished or in
  // their right order.
  const rightPrograms = (lesson: Lesson): string[] => {
    switch (lesson.template_name) {
      case 'explanation':
        return lesson.steps.flatMap(({ code }) =>
          code ? [programOf(code)] : [],
        );
      case 'code_organization':
        return [lesson.answer];
      case 'code_completion_exercise':
        return [finished(lesson)];
      default:
        return [
          ...(lesson.code ? [programOf(lesson.code)] : []),
          ...(optionsAreLines(lesson) ? [lesson.answer] : []),
        ];
    }
  };
  // The code of the wrong options, which may not work.
  const wrongCode = (lesson: Lesson): string[] => {
    if (lesson.template_name === 'code_completion_exercise') {
      return Object.values(lesson.alternatives).map((o) => filled(lesson, o));
    }
    return optionsAreLines(lesson) ? Object.values(lesson.alternatives) : [];
  };

  runs('use in a program only what the path has taught until that unit', () => {
    for (const lesson of inUnits) {
      const unit = unitOf(lesson);
      for (const [index, found] of (
        python(READ_ALL, rightPrograms(lesson)) as Read[]
      ).entries()) {
        const untaught = [
          ...found.known.filter((n) => !taughtUntil(unit, 'known').includes(n)),
          ...found.signs.filter((s) => !taughtUntil(unit, 'signs').includes(s)),
          ...found.values.filter(
            (v) => !taughtUntil(unit, 'values').includes(v),
          ),
          // Variables come with unit 3.
          ...(unit < 3 ? found.names : []),
          ...(found.comment ? ['a comment'] : []),
        ];
        expect({ id: lesson.record.id, program: index + 1, untaught }).toEqual({
          id: lesson.record.id,
          program: index + 1,
          untaught: [],
        });
      }
    }
  });

  runs('use nowhere what comes after unit 3, also in a wrong option', () => {
    for (const lesson of inUnits) {
      const code = [...rightPrograms(lesson), ...wrongCode(lesson)];
      for (const found of python(READ_ALL, code) as Read[]) {
        const later = [
          ...[...found.known, ...found.signs].filter((t) => LATER.includes(t)),
          ...found.values.filter((value) => value.startsWith('other')),
          ...(found.comment ? ['a comment'] : []),
        ];
        expect({ id: lesson.record.id, later }).toEqual({
          id: lesson.record.id,
          later: [],
        });
      }
    }
  });

  it('keep every line of code short enough for a phone', () => {
    for (const lesson of inUnits) {
      const lines = [...rightPrograms(lesson), ...wrongCode(lesson)].flatMap(
        (program) => program.split('\n'),
      );
      for (const line of lines) {
        expect({ line, length: line.length <= 34 }).toEqual({
          line,
          length: true,
        });
      }
    }
  });

  // One question with four options can be right by luck.
  it('give every objective at least two lessons of different kinds', () => {
    const kindOf = (lesson: Lesson) =>
      'options_are_output' in lesson ? 'predict' : lesson.template_name;
    const objectives = lessonObjectives
      .map(({ id }) => id)
      .filter((id) => /^[SOV]\d$/.test(id));

    expect(objectives).toHaveLength(11);
    for (const id of objectives) {
      const kinds = new Set(
        inUnits.filter((l) => l.record.objective === id).map(kindOf),
      );
      expect({ id, kinds: kinds.size >= 2 }).toEqual({ id, kinds: true });
    }
    for (const lesson of inUnits) {
      expect(objectives).toContain(lesson.record.objective);
    }
  });

  it('open every objective with an explanation, before its first question', () => {
    const explained = new Set<string>();
    // S1 is explained with S2: one print, then two.
    const WITH = { S1: 'S2', O3: 'O2' };
    for (const lesson of inUnits) {
      const { objective } = lesson.record;
      if (lesson.template_name === 'explanation') {
        explained.add(objective);
      } else {
        expect({ id: lesson.record.id, explained: true }).toEqual({
          id: lesson.record.id,
          explained: explained.has(WITH[objective] ?? objective),
        });
      }
    }
  });

  it('put the right option under every letter, none of them too often', () => {
    const withOptions = inUnits.filter(hasOptions);
    const letters = withOptions.map(rightLetter);
    const longest = withOptions.filter((lesson) => {
      const right = lesson.alternatives[rightLetter(lesson)].length;
      return Object.values(lesson.alternatives).every(
        (option) =>
          option === lesson.alternatives[rightLetter(lesson)] ||
          option.length < right,
      );
    });

    for (const letter of ['a', 'b', 'c', 'd']) {
      const share = letters.filter((l) => l === letter).length / letters.length;
      expect({ letter, share: share <= 0.4 && share >= 0.1 }).toEqual({
        letter,
        share: true,
      });
    }
    // Nor is the right option the longest one more often than by chance.
    expect(longest.length / withOptions.length).toBeLessThanOrEqual(0.25);
  });

  it('say texto, número inteiro and número decimal, calmly, in every text', () => {
    for (const lesson of inUnits) {
      const shown = { ...lesson, record: undefined };
      const text = JSON.stringify(shown);

      expect(text).not.toMatch(/errad/i);
      expect(text).not.toMatch(/string|cadeia|ponto flutuante|número real/i);
      // "Não" and "Errado" never open a text: nothing judges the student.
      expect(text).not.toMatch(/"(Não|Errado|Incorreto)[ ,.!]/);
    }
  });
});
