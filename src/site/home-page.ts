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

export const homePage = () =>
  sitePage(
    {
      title: 'CodeXLogi: um tutor de programação calmo e acessível',
      current: '/',
    },
    `<section class="hero"><div class="wrap">
<div class="say"><h1>Um tutor de programação calmo e acessível</h1>
<p>Feito primeiro para estudantes autistas e aberto a quem tem 18 anos ou mais e quer aprender a programar. Lições curtas de Python e um tutor com inteligência artificial, no seu ritmo.</p>
<p>O app está em preparação para o teste fechado. A imagem é um exemplo, e as lições ainda são rascunhos.</p>
<p class="row"><a class="button main" href="/waitlist">Entrar na lista do beta</a><a class="button" href="/guide">Ler a documentação</a></p></div>
<div class="phone"><img src="/site/lesson-path.webp" alt="Tela do app com as lições de Python em ordem: as concluídas, a atual e as próximas."></div>
</div></section>
<div class="wrap doors">
${DOORS.map(
  ({ title, text, links }) =>
    `<div><h2>${title}</h2><p>${text}</p><ul>${links
      .map(([path, name]) => `<li><a href="${path}">${name}</a></li>`)
      .join('')}</ul></div>`,
).join('\n')}
</div>`,
  );
