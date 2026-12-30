import { isRightAnswer } from './grading';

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
