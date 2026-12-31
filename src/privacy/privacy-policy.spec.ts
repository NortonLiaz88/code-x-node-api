import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';
import {
  PRIVACY_POLICY_VERSION,
  missingFacts,
  policySections,
} from './privacy-policy';

const NOTHING_YET = { controller: '', contact: '', modelCompany: '' };
const FACTS = {
  controller: 'Ana Souza',
  contact: 'privacidade@example.com',
  modelCompany: 'Exemplo Ltda.',
};

const textOf = (title: string, facts = NOTHING_YET) =>
  policySections(facts).find((section) => section.title === title)?.text;

describe('the privacy policy', () => {
  it('says what is kept of each answer, also in the lessons of ordering lines', () => {
    expect(textOf('Suas respostas nas lições')).toContain(
      'Em cada lição, guardamos a opção que você escolheu. ' +
        'Nas lições de ordenar linhas, guardamos a posição da primeira linha fora do lugar. ' +
        'Guardamos também se você acertou, o número da tentativa, a versão da lição e se você pediu para ver a resposta.',
    );
  });

  it('says what is counted, what for, and that it shows nobody', () => {
    expect(textOf('Suas respostas nas lições')).toContain(
      'Contamos quantos estudantes acertaram e quantos escolheram cada opção. ' +
        'Assim sabemos quais lições precisam melhorar. ' +
        'Essa contagem não mostra quem respondeu.',
    );
  });

  it('tells the fewest students a count needs, as the totals apply it', () => {
    expect(textOf('Suas respostas nas lições')).toContain(
      `Ela só aparece quando pelo menos ${MINIMUM_STUDENTS_FOR_TOTALS} estudantes responderam.`,
    );
  });

  // The text changed, so sign-up records consent to a new version.
  it('is a newer version than the one without these sentences', () => {
    expect(PRIVACY_POLICY_VERSION > '2026-12-31').toBe(true);
  });

  it('names the company that gets what is written to the tutor, or says that nobody does', () => {
    expect(textOf('O tutor')).toContain('roda nos servidores do projeto');

    const hosted = textOf('O tutor', FACTS);
    expect(hosted).toContain('é enviado à empresa Exemplo Ltda.');
    expect(hosted).not.toContain('servidores do projeto');
  });

  it('says who answers for the data once it is known', () => {
    const title = 'Quem responde pelos seus dados';

    expect(textOf(title)).toBeUndefined();
    expect(textOf(title, FACTS)).toBe(
      'Ana Souza. Para perguntas ou pedidos, escreva para privacidade@example.com.',
    );
  });

  it('knows which facts are missing', () => {
    expect(missingFacts(NOTHING_YET)).toEqual([
      'controller',
      'contact',
      'modelCompany',
    ]);
    expect(missingFacts(FACTS)).toEqual([]);
  });

  it('says that the backups keep a deleted account for a while', () => {
    expect(textOf('Por quanto tempo')).toContain('em até 14 dias');
  });

  // The same list as in the app's switches and in docs/firebase.md.
  it.each([
    'que erro foi e em que parte do código',
    'a memória e o espaço livres',
    'o fuso horário',
    'a versão do app',
    'o modelo do celular',
    'a versão do Android',
    'uma lição foi aberta ou terminada',
    'uma conversa com o tutor começou',
    'o idioma, o país',
    'o código aleatório',
  ])('says what Firebase gets when it is on: %s', (item) => {
    expect(textOf('As três opções do Firebase')).toContain(item);
  });

  it('says what stays with Google after the account is deleted', () => {
    expect(textOf('Google Firebase')).toContain('Ele começa desligado');
    expect(textOf('Por quanto tempo')).toContain(
      'não conseguimos achar esses dados para apagar',
    );
  });
});
