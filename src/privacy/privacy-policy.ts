import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';

// The privacy policy the app shows at sign-up and in settings, and the page
// /privacidade. Changing the text means a new version: sign-up only accepts
// the current one. One fact at a time, in literal words.
export const PRIVACY_POLICY_VERSION = '2027-01-01';

/**
 * What only the owner knows. The launch waits for the three: LGPD asks who
 * answers for the data and how to reach them, and the text must name the
 * company that gets what a student writes to the tutor. While one is empty
 * the API says so in its log when it starts in production.
 */
export const POLICY_FACTS = {
  /** The person or company that answers for the data. */
  controller: '',
  /** An email that a person reads. */
  contact: '',
  /** The company that runs the language model, when it isn't the project. */
  modelCompany: '',
};

export const missingFacts = (facts = POLICY_FACTS): string[] =>
  Object.entries(facts)
    .filter(([, value]) => !value)
    .map(([name]) => name);

type Section = { title: string; text: string };

export const policySections = (facts = POLICY_FACTS): Section[] => [
  {
    title: 'O que guardamos',
    text:
      'Seu nome de usuário, email, celular (se você informar) e senha protegida. ' +
      'Suas respostas do cadastro: linguagem, nível, temas de interesse e motivação. ' +
      'Seu progresso nas lições, os dias em que você estudou e as conversas com o tutor. ' +
      'Se você reportar uma resposta do tutor, guardamos a resposta, a sua pergunta e o motivo.',
  },
  {
    title: 'Suas respostas nas lições',
    text:
      'Em cada lição, guardamos a opção que você escolheu. ' +
      'Nas lições de ordenar linhas, guardamos a posição da primeira linha fora do lugar. ' +
      'Guardamos também se você acertou, o número da tentativa, a versão da lição ' +
      'e se você pediu para ver a resposta. ' +
      'Contamos quantos estudantes acertaram e quantos escolheram cada opção. ' +
      'Assim sabemos quais lições precisam melhorar. ' +
      'Essa contagem não mostra quem respondeu. ' +
      `Ela só aparece quando pelo menos ${MINIMUM_STUDENTS_FOR_TOTALS} estudantes responderam.`,
  },
  {
    title: 'Para que usamos',
    text:
      'Para você entrar na sua conta, fazer as lições, conversar com o tutor e ver seu progresso. ' +
      'Também olhamos números gerais de uso, como quanto o tutor demora para responder. ' +
      'A equipe lê as respostas do tutor que você reporta. ' +
      'Não vendemos seus dados e não mostramos anúncios.',
  },
  {
    title: 'O tutor',
    text:
      'O tutor é uma inteligência artificial e pode errar. ' +
      (facts.modelCompany
        ? `O que você escreve no chat é enviado à empresa ${facts.modelCompany}, que gera a resposta para o CodeX. ` +
          'Junto vão as últimas mensagens da conversa. Não enviamos seu nome, seu email ou seu celular. ' +
          'Essa empresa pode guardar os dados fora do Brasil. '
        : 'O que você escreve no chat é enviado a um modelo de linguagem para gerar a resposta. ' +
          'Nesta versão de testes, o modelo roda nos servidores do projeto. ') +
      'Não escreva no chat informações de saúde ou outros dados pessoais: ' +
      'se escrever, eles ficam guardados junto com a conversa.',
  },
  {
    title: 'Google Firebase',
    text:
      'O Firebase é um serviço do Google que o app pode usar. Ele começa desligado: ' +
      'nada é enviado até você ligar uma opção em Conta, Configurações. ' +
      'Nunca enviamos ao Firebase seu nome, seu email, seu celular, suas respostas ' +
      'ou suas conversas com o tutor. ' +
      'Com uma opção ligada, o Firebase cria um código aleatório para o app neste celular ' +
      'e o Google pode guardar os dados fora do Brasil. ' +
      'Para desligar, toque de novo na opção. Sair da conta ou apagar a conta desliga todas. ' +
      'O código aleatório fica no celular até o app ser desinstalado, e não é enviado com tudo desligado.',
  },
  {
    title: 'As três opções do Firebase',
    text:
      '"Enviar avisos de falha": quando o app falha, envia que erro foi e em que parte do código, ' +
      'a versão do app, o modelo do celular, a versão do Android, ' +
      'a memória e o espaço livres, e o código aleatório. ' +
      'Ligar ou desligar esta opção vale por completo depois de fechar e abrir o app. ' +
      '"Enviar dados de uso": envia que uma lição foi aberta ou terminada, ' +
      'o tipo, o assunto e a linguagem da lição, e que uma conversa com o tutor começou. ' +
      'Junto vão a versão do app, o modelo do celular, a versão do Android, o idioma, o país, ' +
      'o fuso horário e o código aleatório. ' +
      '"Receber avisos do CodeX": o celular recebe um código para o app poder mostrar ' +
      'poucos avisos, sem som e sem vibração. O Google recebe esse código, a versão do app, ' +
      'a versão do Android, o idioma, o país e o fuso horário.',
  },
  {
    title: 'Por quanto tempo',
    text:
      'Guardamos seus dados e suas conversas enquanto sua conta existir. ' +
      'Quando você apaga a conta, apagamos tudo: conta, respostas, progresso e conversas. ' +
      'As cópias de segurança do servidor são apagadas em até 14 dias. ' +
      'Se você ligou uma opção do Firebase, o que o Google já recebeu não tem seu nome nem sua conta. ' +
      'Por isso não conseguimos achar esses dados para apagar. O Google os guarda por alguns meses.',
  },
  {
    title: 'Seus direitos',
    text:
      'No app, em Conta, você pode ler esta política, baixar uma cópia dos seus dados e ' +
      'apagar sua conta a qualquer momento. Esses direitos vêm da LGPD (Lei 13.709/2018).',
  },
  ...(facts.controller && facts.contact
    ? [
        {
          title: 'Quem responde pelos seus dados',
          text: `${facts.controller}. Para perguntas ou pedidos, escreva para ${facts.contact}.`,
        },
      ]
    : []),
];

export const PRIVACY_POLICY_SECTIONS = policySections();
