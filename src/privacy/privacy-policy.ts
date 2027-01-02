import { MINIMUM_STUDENTS_FOR_TOTALS } from 'src/lesson-answers/minimum-students';

// The privacy policy the app shows at sign-up and in settings, and the page
// /privacy. Changing the text means a new version: sign-up only accepts
// the current one. One fact at a time, in literal words.
export const PRIVACY_POLICY_VERSION = '2027-01-03';

/** What only the owner decides. The LGPD asks for the first two. */
export const POLICY_FACTS = {
  /** Who answers for the data. */
  controller:
    'Vitor Norton de Lima Azevedo, licenciado em Computação e dono do CodeXLogi',
  /** An email that a person reads. */
  contact: 'codextutor.app@gmail.com',
  /**
   * The company that runs the language model, or null while it runs on the
   * project's own server. Before a server uses a company's model
   * (LLM_PROVIDER in code-x-ai), put its name here, with a new version.
   */
  modelCompany: null as string | null,
};

type Section = { title: string; text: string };

export const policySections = (facts = POLICY_FACTS): Section[] => [
  {
    title: 'Para quem é o CodeXLogi',
    text: 'O CodeXLogi é para quem tem 18 anos ou mais.',
  },
  {
    title: 'O que guardamos',
    text:
      'Seu nome de usuário, email, celular (se você informar) e senha protegida. ' +
      'Suas respostas do cadastro: linguagem, nível, temas de interesse e motivação. ' +
      'Seu progresso nas lições, os dias em que você estudou e as conversas com o tutor. ' +
      'Se você reportar uma resposta do tutor, guardamos a resposta, a sua pergunta e o motivo.',
  },
  {
    title: 'Se você entra com Google, GitHub ou Facebook',
    text:
      'Você escolhe se quer entrar assim. A empresa escolhida nos envia o seu email e o número da sua conta nela. ' +
      'Guardamos esse número para reconhecer você na próxima vez. ' +
      'Não recebemos a sua senha nem os seus contatos, e não publicamos nada. ' +
      'A empresa fica sabendo que você usa o CodeXLogi, e pode guardar isso fora do Brasil. ' +
      'Não contamos a ela o que você faz no app. ' +
      'Se você não terminar de entrar, apagamos o que recebemos em até 2 horas.',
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
    title: 'Quando você relata um problema',
    text:
      'Em "Relatar um problema", guardamos o tipo de problema, o texto que você escreveu, ' +
      'a hora, a tela e a lição em que você estava, a versão da lição, a versão do app, ' +
      'a versão do Android e o modelo do celular. Guardamos também se o problema já foi resolvido. ' +
      'O relato fica ligado à sua conta. ' +
      `Ele também chega por email a quem cuida do CodeXLogi, em ${facts.contact}, ` +
      'sem o seu nome, seu email ou seu celular. ' +
      'Essa caixa de email é do Gmail, um serviço do Google, que pode guardar os emails fora do Brasil. ' +
      'Podemos responder para o email da sua conta.',
  },
  {
    title: 'Quando você troca o email',
    text:
      'Guardamos o novo email, a hora do pedido e quantas vezes você digitou o código por até 25 horas. ' +
      'O código que enviamos não é guardado, só um resumo dele, feito com uma chave do servidor. ' +
      'Quando você troca o email no app, avisamos o email antigo e o novo. ' +
      'Para ninguém usar o CodeXLogi para encher uma caixa de email, contamos os códigos e os links de senha ' +
      'enviados a cada endereço. Essa contagem usa um resumo do endereço, sem ligação com a sua conta. ' +
      'Ela é apagada em até 25 horas, mesmo que você apague a conta antes.',
  },
  {
    title: 'Para que usamos',
    text:
      'Para você entrar na sua conta, fazer as lições, conversar com o tutor e ver seu progresso. ' +
      'Também olhamos números gerais de uso, como quanto o tutor demora para responder. ' +
      'A equipe lê as respostas do tutor que você reporta. ' +
      'Os emails do CodeXLogi, como o de trocar a senha, saem pelo Gmail, um serviço do Google. ' +
      'O Google recebe o seu email e o texto da mensagem, e pode guardar os dois fora do Brasil. ' +
      'Não vendemos seus dados e não mostramos anúncios.',
  },
  {
    title: 'Onde ficam os seus dados',
    text:
      'Seus dados ficam guardados em um computador do CodeXLogi, no Brasil. Os emails do CodeXLogi ficam no Gmail. ' +
      'O app se conecta a esse computador pela internet, através da Cloudflare, uma empresa que faz essa ligação. ' +
      'Os dados passam pela Cloudflare no caminho, e isso pode acontecer fora do Brasil.',
  },
  {
    title: 'O tutor',
    text:
      'O tutor é uma inteligência artificial e pode errar. ' +
      (facts.modelCompany
        ? `O que você escreve no chat é enviado à empresa ${facts.modelCompany}, que gera a resposta para o CodeXLogi. ` +
          'Junto vão as últimas mensagens da conversa. Não enviamos seu nome, seu email ou seu celular. ' +
          'Essa empresa pode guardar os dados fora do Brasil. '
        : 'O modelo que gera as respostas roda no computador do CodeXLogi. ' +
          'O que você escreve no chat não é enviado a nenhuma empresa de inteligência artificial. ') +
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
      '"Receber avisos do CodeXLogi": o celular recebe um código para o app poder mostrar ' +
      'poucos avisos, sem som e sem vibração. O Google recebe esse código, a versão do app, ' +
      'a versão do Android, o idioma, o país e o fuso horário.',
  },
  {
    title: 'Por quanto tempo',
    text:
      'Guardamos seus dados e suas conversas enquanto sua conta existir. ' +
      'Quando você apaga a conta, apagamos tudo: conta, respostas, progresso e conversas. ' +
      'As cópias de segurança do servidor são apagadas em até 14 dias. ' +
      'Os emails com os problemas que você relatou são apagados em até 90 dias depois de chegarem. ' +
      'Os emails que o CodeXLogi envia para você são apagados da caixa do CodeXLogi em até 90 dias depois do envio. ' +
      'Se você ligou uma opção do Firebase, o que o Google já recebeu não tem seu nome nem sua conta. ' +
      'Por isso não conseguimos achar esses dados para apagar. O Google os guarda por alguns meses.',
  },
  {
    title: 'Seus direitos',
    text:
      'No app, em Conta, você pode ler esta política, baixar uma cópia dos seus dados e ' +
      'apagar sua conta a qualquer momento. Esses direitos vêm da LGPD (Lei 13.709/2018).',
  },
  {
    title: 'Quem responde pelos seus dados',
    text: `${facts.controller}. Para perguntas ou pedidos, escreva para ${facts.contact}.`,
  },
];

export const PRIVACY_POLICY_SECTIONS = policySections();
