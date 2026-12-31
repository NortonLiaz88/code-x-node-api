import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';
import {
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
} from './privacy-policy';

const textOf = (title: string) =>
  PRIVACY_POLICY_SECTIONS.find((section) => section.title === title).text;

describe('the privacy policy', () => {
  it('says what is kept of each answer, also in the lessons of ordering lines', () => {
    expect(textOf('O que guardamos')).toContain(
      'Em cada lição, guardamos a opção que você escolheu. ' +
        'Nas lições de ordenar linhas, guardamos a posição da primeira linha fora do lugar. ' +
        'Guardamos também se você acertou, o número da tentativa, a versão da lição e se você pediu para ver a resposta.',
    );
  });

  it('says what is counted, what for, and that it shows nobody', () => {
    expect(textOf('Para que usamos')).toContain(
      'Contamos quantos estudantes acertaram e quantos escolheram cada opção. ' +
        'Assim sabemos quais lições precisam melhorar. ' +
        'Essa contagem não mostra quem respondeu.',
    );
  });

  it('tells the fewest students a count needs, as the totals apply it', () => {
    expect(textOf('Para que usamos')).toContain(
      `Ela só aparece quando pelo menos ${MINIMUM_STUDENTS_FOR_TOTALS} estudantes responderam.`,
    );
  });

  // The text changed, so sign-up records consent to a new version.
  it('is a newer version than the one without these sentences', () => {
    expect(PRIVACY_POLICY_VERSION > '2026-10-12').toBe(true);
  });
});
