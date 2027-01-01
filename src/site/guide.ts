import { PASSWORD_RULES } from 'src/main/dto/auth/password-rules';
import { LESSON_REWARD } from 'src/progress/progress.service';
import { POLICY_FACTS } from 'src/privacy/privacy-policy';
import { resetConfig } from 'src/password-reset/password-reset.config';
import {
  dailyQuestionLimit,
  QUESTIONS_LEFT_FROM,
  totalDailyQuestionLimit,
} from 'src/service/chat/tutor-limits';
import { WRONG_ANSWERS_TO_SEE_ANSWER } from 'src/user-activities/grading';
import { escapeHtml } from 'src/web/page';

export type GuidePage = { slug: string; title: string; body: () => string };

const code = (text: string) =>
  `<pre tabindex="0"><code>${escapeHtml(text)}</code></pre>`;

const questionsADay = () => {
  const limit = dailyQuestionLimit();
  const everyone = totalDailyQuestionLimit()
    ? '<p>Também há um limite por dia para todos os estudantes juntos. Se ele acabar, o tutor volta no dia seguinte, e as lições continuam abertas.</p>'
    : '';
  return limit
    ? `<h2>Quantas perguntas por dia</h2><p>São ${limit} perguntas por dia para cada estudante. Quando faltam ${QUESTIONS_LEFT_FROM} ou menos, o app avisa. Uma pergunta que o tutor não conseguiu responder normalmente não conta.</p>${everyone}`
    : everyone;
};

// The policy says it in full, and changes with the same fact.
const tutorModel = () =>
  POLICY_FACTS.modelCompany
    ? `<li>O que você escreve no chat é enviado à empresa ${POLICY_FACTS.modelCompany}, que gera a resposta do tutor.</li>`
    : '<li>O modelo do tutor roda nesse mesmo computador. O que você escreve no chat não vai para nenhuma empresa de inteligência artificial.</li>';

/**
 * The guide, in the order of its menu. Text that students read: short,
 * literal and in Portuguese. It says only what the app does today.
 */
export const GUIDE: { title: string; pages: GuidePage[] }[] = [
  {
    title: 'Para quem estuda',
    pages: [
      {
        slug: 'start',
        title: 'Primeiros passos',
        body: () => `<p>O CodeXLogi é um app Android para aprender a programar, para quem tem 18 anos ou mais. Ele ainda não está na loja: o teste fechado vem primeiro, e você pode <a href="/waitlist">entrar na lista</a>.</p>
<h2>Criar a conta</h2>
<p>O cadastro tem cinco passos curtos:</p>
<ol><li>Email, nome de usuário e senha. O celular é opcional. A senha precisa de pelo menos ${PASSWORD_RULES.minLength} caracteres e um número. Aqui você também confirma que tem 18 anos ou mais e aceita a política de privacidade.</li><li>A linguagem que você quer aprender. Por enquanto, só Python tem lições.</li><li>O quanto você já sabe.</li><li>Os assuntos de que você gosta.</li><li>Por que você quer aprender. Este passo é opcional.</li></ol>
<p>O nível que você escolhe define o seu primeiro curso. O curso avançado ainda não tem lições, e o intermediário tem poucas. Você pode trocar de curso depois, e o progresso de cada um fica guardado.</p>
<h2>As duas partes do app</h2>
<p>Em <strong>Início</strong> ficam as lições, em ordem. Com o <strong>tutor</strong> você conversa quando tiver uma dúvida. Você pode usar só uma delas.</p>`,
      },
      {
        slug: 'tutor',
        title: 'O tutor',
        body: () => `<p>O Logi é um tutor com inteligência artificial. Ele pode errar, e cada resposta tem um botão para reportar.</p>
<h2>Como começar</h2>
<p>Escolha um assunto e o que você veio fazer.</p>
<table><thead><tr><th>Assunto</th><th>O que ele ensina</th></tr></thead><tbody><tr><td>Fundamentos</td><td>Variáveis, laços, funções</td></tr><tr><td>Estruturas de dados</td><td>Listas, pilhas, árvores, grafos</td></tr><tr><td>Algoritmos</td><td>Busca, ordenação, complexidade</td></tr><tr><td>Recursão e PD</td><td>Recursão, memoização</td></tr></tbody></table>
<p>Você pode entender um conceito, entender um código, resolver um erro, planejar um exercício ou praticar.</p>
<h2>Dicas antes da resposta</h2>
<p>Ao resolver um erro ou planejar um exercício, o tutor vai por partes: começa com uma pergunta e chega à solução completa em quatro níveis.</p>
${questionsADay()}
<h2>Sem internet</h2>
<p>A pergunta espera no celular e é enviada quando a conexão volta.</p>`,
      },
      {
        slug: 'lessons',
        title: 'As lições',
        body: () => `<p>As lições vêm em ordem. Cada uma abre quando a anterior termina, e uma lição terminada pode ser feita de novo.</p>
<p><strong>Uma lição é um rascunho até um professor aprovar.</strong> Em janeiro de 2027, todas ainda são rascunhos. Quem participa do teste fechado vê cada uma com a palavra "Rascunho".</p>
<h2>Os cinco tipos</h2>
<ul><li><strong>Explicação:</strong> de dois a quatro passos para ler.</li><li><strong>O que este código mostra?</strong> Você escolhe o que aparece na tela.</li><li><strong>Múltipla escolha:</strong> você escolhe uma opção.</li><li><strong>Completar o código:</strong> você toca nas palavras que faltam.</li><li><strong>Ordenar o código:</strong> cada linha sobe ou desce com um botão.</li></ul>
<h2>Quando a resposta não está certa</h2>
<p>Errar não tira pontos, e nenhuma lição tem cronômetro. O app explica por que aquela opção não serve, quando a lição tem essa explicação. Depois de ${WRONG_ANSWERS_TO_SEE_ANSWER} respostas erradas, você pode tocar em "Ver a resposta certa". Essa lição não dá diamantes nem XP, e a próxima abre.</p>
<h2>Diamantes, XP e dias de estudo</h2>
<p>A primeira resposta certa de cada lição dá ${LESSON_REWARD.diamonds} diamantes e ${LESSON_REWARD.experience} XP. O app conta os dias em que você estudou e não cobra dias seguidos.</p>`,
      },
      {
        slug: 'accessibility',
        title: 'Acessibilidade',
        body: () => `<h2>No app</h2>
<p>Em Conta, Configurações, há três chaves: <strong>Efeitos sonoros</strong>, <strong>Resposta tátil</strong> (a vibração) e <strong>Animações</strong>. Cada uma vale na hora.</p>
<h2>No celular</h2>
<ul><li>Se o celular está configurado para reduzir ou remover animações, as telas do app mudam sem animação.</li><li>A letra segue o tamanho que você escolheu no celular, até 200 %.</li></ul>
<h2>Em todas as telas</h2>
<ul><li>Tudo funciona com toques. Nada precisa ser arrastado.</li><li>Os botões e campos têm nome para o leitor de tela TalkBack.</li></ul>
<h2>O que ainda não sabemos</h2>
<p>A primeira versão foi testada com estudantes autistas. A de hoje ainda não foi, e nenhum especialista em autismo a revisou. Uma pessoa também ainda precisa conferir as lições com o TalkBack.</p>`,
      },
    ],
  },
  {
    title: 'Sua conta',
    pages: [
      {
        slug: 'password',
        title: 'Esqueci minha senha',
        body: () => `<ol><li>No app, na tela de entrada, toque em "Esqueci minha senha" e escreva seu email.</li><li>Abra o email no celular em que o app está instalado e toque no link.</li><li>Na página que abre, toque em "Abrir o CodeXLogi" e escolha a nova senha.</li></ol>
<p>O link funciona uma vez e por ${resetConfig().ttlMinutes} minutos. Quando você pede outro e ele chega, o anterior para de funcionar. Enviamos até 5 links por hora e 10 por dia. Depois disso, o último link continua valendo.</p>
<p>Se nenhum email chegar, veja a caixa de spam e confira se o endereço é o da sua conta. Por segurança, o app responde igual quando o email não tem conta.</p>`,
      },
      {
        slug: 'your-data',
        title: 'Seus dados',
        body: () => `<p>Este é um resumo. O texto que vale é a <a href="/privacy">política de privacidade</a>.</p>
<ul><li>Guardamos os dados do cadastro, o progresso, as respostas das lições e as conversas com o tutor.</li><li>Eles ficam em um computador do CodeXLogi, no Brasil. No caminho, passam pela Cloudflare, o que pode acontecer fora do Brasil.</li><li>Os emails do CodeXLogi saem pelo Gmail, que pode guardar uma cópia fora do Brasil.</li>${tutorModel()}<li>Se você relatar um problema, o relato também chega à caixa de email do CodeXLogi, no Gmail, e é apagado dela em até 90 dias.</li><li>O Google Firebase começa desligado. Nada é enviado a ele até você ligar uma opção.</li><li>Não vendemos seus dados e não mostramos anúncios.</li></ul>
<h2>Baixar ou apagar</h2>
<p>No app, em Conta, você pode baixar uma cópia dos seus dados ou apagar a conta. Sem o app, use a página <a href="/delete-account">Apagar minha conta</a>. As cópias de segurança do servidor são apagadas em até 14 dias.</p>`,
      },
    ],
  },
  {
    title: 'Para quem desenvolve',
    pages: [
      {
        slug: 'architecture',
        title: 'Como as peças se conectam',
        body: () => `<p>O CodeXLogi tem três repositórios abertos. No código, ele se chama CodeX.</p>${code(`app ──HTTP──▶ API ──HTTP──▶ tutor ──▶ modelo (Ollama)
               │              │
               ├── PostgreSQL └── MongoDB (conversas)
               ├── MongoDB (lições)
               └── MinIO (arquivos)`)}
<ul><li><a href="https://github.com/NortonLiaz88/code-x">code-x</a>: o app, em React Native.</li><li><a href="https://github.com/NortonLiaz88/code-x-node-api">code-x-node-api</a>: a API, em NestJS. Cuida de contas, cursos, lições, progresso e conversas.</li><li><a href="https://github.com/NortonLiaz88/code-x-ai">code-x-ai</a>: o tutor, em Python. Recebe a pergunta da API e fala com o modelo.</li></ul>
<p>O app nunca fala direto com o tutor nem com os bancos de dados. A descrição completa está no <a href="https://github.com/NortonLiaz88/code-x-node-api#readme">README da API</a>, em inglês.</p>`,
      },
      {
        slug: 'run-locally',
        title: 'Rodar na sua máquina',
        body: () => `<p>Você precisa do Docker com o Compose. O modelo usa uma placa NVIDIA, com o NVIDIA Container Toolkit. Sem a placa, apague o bloco <code>deploy</code> do serviço <code>ollama</code> no <code>docker-compose.yml</code>.</p>
<h2>1. Baixar e preparar</h2>${code(`git clone https://github.com/NortonLiaz88/code-x-node-api.git
git clone https://github.com/NortonLiaz88/code-x-ai.git
cp code-x-ai/.env.example code-x-ai/.env
cd code-x-node-api && cp .env.example .env`)}<p>No <code>.env</code> da API, preencha <code>JWT_SECRET_KEY</code>, <code>JWT_REFRESH_SECRET_KEY</code>, <code>MINIO_ACCESS_KEY</code> e <code>MINIO_SECRET_KEY</code>. Use um resultado diferente deste comando em cada um:</p>${code('openssl rand -hex 32')}
<h2>2. Subir tudo</h2>${code('docker compose up --build')}<p>A primeira vez demora, porque baixa o modelo (cerca de 5 GB). Está pronto quando aparece <code>Nest application successfully started</code>.</p>
<h2>3. Conferir</h2>${code('curl http://localhost:8000/health')}<p>Todas as rotas, com login ou não, aparecem em <code>http://localhost:8000/docs</code>. Essa página só existe na sua máquina: em produção ela fica desligada.</p>
<h2>4. Abrir o app</h2>
<p>Siga o <a href="https://github.com/NortonLiaz88/code-x#setup">README do app</a>. No emulador Android, use <code>API_URL=http://10.0.2.2:8000</code>.</p>`,
      },
      {
        slug: 'lesson-sources',
        title: 'Como as lições são feitas',
        body: () => `<p>Uma lição só é oficial quando duas coisas são verdade:</p>
<ol><li>Um professor de introdução à programação, que não a escreveu, aprovou a versão exata que os estudantes recebem.</li><li>Cada escolha vem de uma fonte, ou da experiência do professor que revisou, e diz qual.</li></ol>
<h2>De onde vem cada coisa</h2>
<ul><li><strong>O que ensinar:</strong> os currículos CS2023 e da Sociedade Brasileira de Computação.</li><li><strong>Em que ordem:</strong> livros usados em primeiros cursos.</li><li><strong>Onde se erra:</strong> pesquisas sobre quem está começando, duas delas brasileiras.</li><li><strong>Se o código funciona:</strong> um teste roda os programas das lições com Python.</li></ul>
<h2>Onde estamos</h2>
<p>As lições são rascunhos escritos com IA. O professor do projeto aprovou os objetivos das unidades 1 a 3 em 31 de dezembro de 2026. As lições dessas unidades são as primeiras que ele revisa.</p>
<p><a href="https://github.com/NortonLiaz88/code-x/blob/main/docs/lessons/README.md">Ler as fontes e o plano completo</a>, em inglês.</p>`,
      },
    ],
  },
];
