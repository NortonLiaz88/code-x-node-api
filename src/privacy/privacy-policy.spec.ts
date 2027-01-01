import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';
import {
  POLICY_FACTS,
  PRIVACY_POLICY_VERSION,
  policySections,
} from './privacy-policy';

const textOf = (title: string, facts = POLICY_FACTS) =>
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
    expect(PRIVACY_POLICY_VERSION > '2027-01-01').toBe(true);
  });

  it('says where the data is, and the companies it goes through', () => {
    expect(textOf('Onde ficam os seus dados')).toContain('Cloudflare');
    expect(textOf('Para que usamos')).toContain('saem pelo Gmail');
  });

  it("says that the model runs on the project's computer, or names the company that runs it", () => {
    expect(textOf('O tutor')).toContain(
      'não é enviado a nenhuma empresa de inteligência artificial',
    );

    const hosted = textOf('O tutor', {
      ...POLICY_FACTS,
      modelCompany: 'Exemplo Ltda.',
    });
    expect(hosted).toContain('é enviado à empresa Exemplo Ltda.');
    expect(hosted).not.toContain('não é enviado a nenhuma empresa');
  });

  it('says who answers for the data and how to reach them', () => {
    expect(textOf('Quem responde pelos seus dados')).toMatch(
      /^\S.+\. Para perguntas ou pedidos, escreva para \S+@\S+\.$/,
    );
  });

  it('says what a problem report keeps, where it goes and until when', () => {
    const text = textOf('Quando você relata um problema');
    for (const item of [
      'o tipo de problema',
      'o texto que você escreveu',
      'a tela e a lição',
      'a versão do app',
      'a versão do Android',
      'o modelo do celular',
      POLICY_FACTS.contact,
    ]) {
      expect(text).toContain(item);
    }
    expect(textOf('Por quanto tempo')).toContain('em até 90 dias');
    expect(textOf('Por quanto tempo')).toContain(
      'em até 90 dias depois do envio',
    );
  });

  it('says what a change of email keeps, and what outlives the account', () => {
    const text = textOf('Quando você troca o email');
    expect(text).toContain('por até 25 horas');
    expect(text).toContain('avisamos o email antigo e o novo');
    expect(text).toContain('mesmo que você apague a conta antes');
  });

  it('says what Google, GitHub or Facebook send and learn, and until when', () => {
    const text = textOf('Se você entra com Google, GitHub ou Facebook');
    expect(text).toContain('o seu email e o número da sua conta nela');
    expect(text).toContain('fica sabendo que você usa o CodeXLogi');
    expect(text).toContain('em até 2 horas');
    expect(PRIVACY_POLICY_VERSION > '2027-01-02').toBe(true);
  });

  it('says that it is for adults', () => {
    expect(textOf('Para quem é o CodeXLogi')).toContain('18 anos ou mais');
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
