import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';
import {
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
} from './privacy-policy';

const textOf = (title: string) =>
  PRIVACY_POLICY_SECTIONS.find((section) => section.title === title).text;

describe('the privacy policy', () => {
  it('says that the chosen option of each answer is kept', () => {
    expect(textOf('O que guardamos')).toContain(
      'Em cada lição, guardamos qual opção você escolheu, se acertou, qual tentativa foi e se você pediu para ver a resposta.',
    );
  });

  it('says what the sums of answers are for, and that they show nobody', () => {
    const text = textOf('Para que usamos');

    expect(text).toContain(
      'Somamos as respostas de todos os estudantes para saber quais lições precisam melhorar.',
    );
    expect(text).toContain('Essas somas não mostram quem respondeu.');
  });

  it('tells the fewest students a sum needs, as the totals apply it', () => {
    expect(textOf('Para que usamos')).toContain(
      `Uma lição só tem soma quando pelo menos ${MINIMUM_STUDENTS_FOR_TOTALS} estudantes responderam.`,
    );
  });

  // The text changed, so sign-up records consent to a new version.
  it('is a newer version than the one without these sentences', () => {
    expect(PRIVACY_POLICY_VERSION > '2026-10-12').toBe(true);
  });
});
