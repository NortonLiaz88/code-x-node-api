import { explanationFor, isRightAnswer } from './grading';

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
