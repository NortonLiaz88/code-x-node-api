import { WRONG_ANSWERS_TO_SEE_ANSWER } from 'src/user-activities/grading';
import { escapeHtml } from 'src/web/page';
import { sitePage } from './site-page';

const DOORS = [
  {
    title: 'Quero estudar',
    text: 'Como usar o app, do cadastro às lições.',
    links: [
      ['/guide/start', 'Primeiros passos'],
      ['/guide/tutor', 'Conversar com o tutor'],
      ['/guide/lessons', 'Fazer as lições'],
      ['/guide/accessibility', 'Ajustar sons, vibração e animações'],
    ],
  },
  {
    title: 'Quero cuidar da minha conta',
    text: 'Seus dados e seu acesso.',
    links: [
      ['/guide/your-data', 'O que guardamos'],
      ['/guide/password', 'Esqueci minha senha'],
      ['/delete-account', 'Apagar minha conta'],
      ['/status', 'Ver se o serviço está no ar'],
    ],
  },
  {
    title: 'Quero ver o código',
    text: 'Três repositórios abertos e uma API.',
    links: [
      ['/guide/architecture', 'Como as peças se conectam'],
      ['/guide/run-locally', 'Rodar na sua máquina'],
      ['/guide/lesson-sources', 'Como as lições são feitas'],
      ['/guide/api', 'Rotas públicas da API'],
    ],
  },
];

type Screen = {
  title: string;
  text: string;
  file: string;
  alt: string;
  /** Show the bottom of the screen, when what matters is there. */
  end?: boolean;
  /** For a width of 640. */
  height?: number;
};

/** What the app does, each with the screen that shows it. */
const FEATURES: Screen[] = [
  {
    title: 'Primeiro, uma explicação',
    text: 'De dois a quatro passos curtos para ler, com exemplos de código e o que cada um mostra. Você avança e volta no seu ritmo.',
    file: 'lesson-explanation.webp',
    alt: 'Passo 3 de 3 de uma explicação: um texto curto, um código em Python, o que ele mostra e o valor da variável.',
  },
  {
    title: 'Um erro tem explicação',
    text: `Quando a lição tem essa explicação, o app diz por que a opção não serve. Você tenta de novo sem perder pontos. Depois de ${WRONG_ANSWERS_TO_SEE_ANSWER} respostas erradas, você pode ver a resposta certa. Nesse caso, a lição não dá diamantes nem XP.`,
    file: 'lesson-wrong-answer.webp',
    alt: 'Uma pergunta com a opção errada marcada, o aviso "Ainda não está certo" e a explicação do erro.',
    end: true,
  },
  {
    title: 'Um tutor para as dúvidas',
    text: 'O Logi explica conceitos, códigos e erros com inteligência artificial. Ele pode sugerir respostas rápidas para você continuar. Ele pode errar, e cada resposta tem um botão para reportar.',
    file: 'tutor-conversation.webp',
    alt: 'Conversa com o tutor sobre laços de repetição, com um exemplo em Python e duas respostas rápidas.',
    end: true,
    height: 1387,
  },
  {
    title: 'Dias de estudo, sem cobrança',
    text: 'O app conta os dias em que você fez uma lição e não cobra dias seguidos. Você pode parar quando quiser, e o progresso fica salvo.',
    file: 'lesson-result.webp',
    alt: 'Tela de lição concluída: 10 diamantes, 20 XP e a frase "Hoje conta como dia de estudo".',
  },
];

const ACCESSIBILITY = [
  [
    'Você controla os efeitos',
    'Sons, vibração e animações têm cada um a sua chave.',
  ],
  [
    'O movimento pode sair',
    'Com as animações desligadas, as telas mudam de uma vez, sem deslizar.',
  ],
  [
    'Nada de arrastar',
    'Tudo funciona com toques. Para ordenar o código, cada linha tem botões.',
  ],
  ['Sem pressa', 'Nenhuma lição tem cronômetro, e errar não tira pontos.'],
  [
    'Letra do seu tamanho',
    'O app segue o tamanho de letra do celular, até 200 %.',
  ],
  [
    'Palavras diretas',
    'As lições usam frases curtas e pedem uma coisa de cada vez.',
  ],
  [
    'Mais do que cor',
    'O que está certo, errado ou bloqueado também aparece escrito.',
  ],
  ['Leitor de tela', 'Os botões e campos têm nome para o TalkBack.'],
];

/** Not recorded yet: each one has its place on the page, and says so. */
const VIDEOS = [
  ['Uma lição do começo ao fim', 'A explicação, a pergunta e o resultado.'],
  [
    'A mesma lição sem animações',
    'Como as telas mudam quando as animações estão desligadas.',
  ],
];

// The size keeps the page from jumping when an image arrives.
const phone = ({
  file,
  alt,
  end,
  height = 1385,
}: Omit<Screen, 'title' | 'text'>) =>
  `<div class="phone${end ? ' end' : ''}"><img src="/site/${file}" alt="${escapeHtml(
    alt,
  )}" width="640" height="${height}" loading="lazy"></div>`;

export const homePage = () =>
  sitePage(
    {
      title: 'CodeXLogi: um tutor de programação calmo e acessível',
      current: '/',
    },
    `<section class="hero"><div class="wrap">
<div class="say"><h1>Um tutor de programação calmo e acessível</h1>
<p>Feito primeiro para estudantes autistas e aberto a quem tem 18 anos ou mais e quer aprender a programar. Lições curtas de Python e um tutor com inteligência artificial, no seu ritmo.</p>
<p>O app está em preparação para o teste fechado. As imagens são exemplos, e as lições ainda são rascunhos.</p>
<p class="row"><a class="button main" href="/waitlist">Entrar na lista do beta</a><a class="button" href="/guide">Ler a documentação</a></p></div>
<div class="phone"><img src="/site/lesson-path.webp" alt="Tela do app com as lições de Python em ordem: as concluídas, a atual e as próximas."></div>
</div></section>
<section class="access" aria-labelledby="accessibility"><div class="wrap">
<div><h2 id="accessibility">Acessibilidade em primeiro lugar</h2>
<p>O CodeXLogi nasceu de uma pesquisa para estudantes autistas. O que foi pensado para manter o foco também pode ajudar quem está começando.</p>
<ul>${ACCESSIBILITY.map(
      ([title, text]) => `<li><strong>${title}</strong>${text}</li>`,
    ).join('')}</ul>
<p><a class="button" href="/guide/accessibility">O que já foi testado e o que falta</a></p></div>
${phone({
  file: 'lesson-order-lines.webp',
  alt: 'Lição de ordenar o código: cada linha tem botões para subir e descer, e a linha que mudou tem o texto "Linha movida".',
})}
</div></section>
<section class="wrap features" aria-labelledby="features">
<h2 id="features">O que você encontra no app</h2>
${FEATURES.map(
  (feature) =>
    `<div class="feature"><div><h3>${feature.title}</h3><p>${
      feature.text
    }</p></div>${phone(feature)}</div>`,
).join('\n')}
</section>
<section class="wrap videos" aria-labelledby="videos">
<h2 id="videos">Veja o app em uso</h2>
<div class="pair">${VIDEOS.map(
      ([title, text]) =>
        `<div><p class="soon">Vídeo em breve</p><h3>${title}</h3><p>${text}</p></div>`,
    ).join('')}</div>
</section>
<div class="wrap doors">
${DOORS.map(
  ({ title, text, links }) =>
    `<div><h2>${title}</h2><p>${text}</p><ul>${links
      .map(([path, name]) => `<li><a href="${path}">${name}</a></li>`)
      .join('')}</ul></div>`,
).join('\n')}
</div>`,
  );
