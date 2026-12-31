import { explanationFor, firstLineOutOfPlace, isRightAnswer } from './grading';

describe('isRightAnswer', () => {
  it('ignores spaces in code completion, where the app joins the words', () => {
    const type = 'code_completion_exercise';

    expect(isRightAnswer(type, 'returna+b', 'return a + b')).toBe(true);
    expect(isRightAnswer(type, 'returnb+a', 'return a + b')).toBe(false);
  });

  it('keeps spaces between words in multiple choice', () => {
    expect(isRightAnswer('multiple_choice', ' 6 ', '6')).toBe(true);
    expect(isRightAnswer('multiple_choice', 'ab', 'a b')).toBe(false);
  });

  it('is wrong when the lesson has no answer or nothing was sent', () => {
    expect(isRightAnswer('code_organization', 'x', undefined)).toBe(false);
    expect(isRightAnswer('multiple_choice', '', '6')).toBe(false);
  });
});

describe('explanationFor', () => {
  const lesson = {
    answer: 'a b',
    alternatives: { a: 'a b', b: 'ab', c: 'b  a', d: 'c' },
    explanations: { a: 'never shown', b: 'why not ab', c: 'why not b a' },
  };

  it('finds the multiple choice option whose text was sent', () => {
    const type = 'multiple_choice';

    expect(explanationFor(type, ' ab ', lesson)).toBe('why not ab');
    expect(explanationFor(type, 'ba', lesson)).toBeUndefined();
  });

  it('finds the code completion option with the same words, ignoring spaces', () => {
    const type = 'code_completion_exercise';

    expect(explanationFor(type, 'ba', lesson)).toBe('why not b a');
  });

  it('has none for the right option, even when the lesson stores one', () => {
    expect(explanationFor('multiple_choice', 'a b', lesson)).toBeUndefined();
    expect(
      explanationFor('code_completion_exercise', 'ab', lesson),
    ).toBeUndefined();
  });

  it('has none for an option without one, an unknown response or another kind of lesson', () => {
    expect(explanationFor('multiple_choice', 'c', lesson)).toBeUndefined();
    expect(explanationFor('multiple_choice', 'zzz', lesson)).toBeUndefined();
    expect(explanationFor('multiple_choice', '', lesson)).toBeUndefined();
    expect(explanationFor('code_organization', 'ab', lesson)).toBeUndefined();
    expect(explanationFor('multiple_choice', 'ab', { answer: 'x' })).toBe(
      undefined,
    );
  });
});

describe('code ordering', () => {
  const type = 'code_organization';
  const lesson = {
    answer: 'a = 1\nb = 2\nfor i in range(2):\n    print(a + b)',
    other_answers: ['b = 2\na = 1\nfor i in range(2):\n    print(a + b)'],
    explanations: { '1': 'first', '2': 'second', '3': 'third' },
  };
  const isRight = (response: string) =>
    isRightAnswer(type, response, lesson.answer, lesson.other_answers);
  const explain = (response: string) => explanationFor(type, response, lesson);

  it('is right in the order of the answer, or of another answer', () => {
    expect(isRight(lesson.answer)).toBe(true);
    expect(isRight(lesson.other_answers[0])).toBe(true);
    expect(isRight('a = 1\nb = 2\n    print(a + b)\nfor i in range(2):')).toBe(
      false,
    );
    expect(isRightAnswer(type, lesson.other_answers[0], lesson.answer)).toBe(
      false,
    );
  });

  it('ignores what comes after a line, and never its indentation', () => {
    expect(
      isRight('a = 1  \r\nb = 2\r\nfor i in range(2):\t\r\n    print(a + b)\r'),
    ).toBe(true);
    expect(isRight('a = 1\nb = 2\nfor i in range(2):\nprint(a + b)')).toBe(
      false,
    );
    expect(isRight(' a = 1\nb = 2\nfor i in range(2):\n    print(a + b)')).toBe(
      false,
    );
    expect(isRight(`${lesson.answer}\n`)).toBe(false);
  });

  it('takes two equal lines for each other', () => {
    const twice = 'x = 1\nx = x * 2\nx = x * 2\nprint(x)';

    expect(isRightAnswer(type, twice, twice)).toBe(true);
    expect(
      firstLineOutOfPlace('x = 1\nx = x * 2\nprint(x)\nx = x * 2', {
        answer: twice,
      }),
    ).toBe(3);
  });

  it('explains the first line that is out of its place', () => {
    expect(explain('for i in range(2):\na = 1\nb = 2\n    print(a + b)')).toBe(
      'first',
    );
    expect(explain('a = 1\nfor i in range(2):\nb = 2\n    print(a + b)')).toBe(
      'second',
    );
    expect(explain('a = 1\nb = 2\n    print(a + b)\nfor i in range(2):')).toBe(
      'third',
    );
  });

  it('counts from the right order that starts most like the one sent', () => {
    // It starts as the other answer does, which then wants "a = 1".
    expect(explain('b = 2\nfor i in range(2):\na = 1\n    print(a + b)')).toBe(
      'second',
    );
    expect(explain('b = 2\na = 1\n    print(a + b)\nfor i in range(2):')).toBe(
      'third',
    );
  });

  it("has no explanation for a right order, or for lines that are not the lesson's", () => {
    expect(explain(lesson.answer)).toBeUndefined();
    expect(explain(lesson.other_answers[0])).toBeUndefined();
    expect(explain('a = 1\nb = 2\nfor i in range(2):')).toBeUndefined();
    expect(
      explain('a = 1\na = 1\nfor i in range(2):\n    print(a + b)'),
    ).toBeUndefined();
    expect(explain('b = 2\na = 1\nfor i in range(2):\nprint(a + b)')).toBe(
      undefined,
    );
    expect(explain(`${lesson.answer}\nb = 3`)).toBeUndefined();
  });

  it('has none when the lesson wrote none for that position', () => {
    const { answer } = lesson;
    const sent = 'b = 2\na = 1\nfor i in range(2):\n    print(a + b)';

    expect(explanationFor(type, sent, { answer })).toBeUndefined();
    expect(
      explanationFor(type, sent, { answer, explanations: { '2': 'second' } }),
    ).toBeUndefined();
    expect(firstLineOutOfPlace(sent, { answer })).toBe(1);
    expect(firstLineOutOfPlace(sent, {})).toBeUndefined();
  });
});
