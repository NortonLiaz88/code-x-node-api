import {
  APP_DOWNLOAD_RATE_LIMIT,
  AUTH_RATE_LIMIT,
  LOGIN_RATE_LIMIT,
  SIGN_UP_RATE_LIMIT,
  SOCIAL_LOGIN_RATE_LIMIT,
  WAITLIST_RATE_LIMIT,
} from 'src/infra/http/security/rate-limits';
import { REFRESH_TOKEN_DAYS } from 'src/infra/cryptography/session';
import { FORGOT_PASSWORD_MESSAGE } from 'src/password-reset/password-reset.controller';
import { resetConfig } from 'src/password-reset/password-reset.config';
import {
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
} from 'src/privacy/privacy-policy';
import {
  FINISH_MINUTES,
  RETURN_MINUTES,
} from 'src/social-login/social-login.config';
import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_CONSENT_VERSION,
} from 'src/waitlist/waitlist-consent';
import { JOINED_MESSAGE } from 'src/waitlist/waitlist.service';

/** One route that answers without a login, as the page /guide/api shows it. */
export type PublicRoute = {
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  /** Requests a minute, when the route has a limit of its own. */
  limit?: number;
  /** What the limit counts, when it isn't one address. */
  limitFor?: string;
  /** May hold the page's own HTML, as `errors` may. */
  note?: string;
  request?: object;
  status?: number;
  /** An example of the JSON answer. */
  answer?: object;
  /** Said in words when the answer isn't JSON. */
  answerText?: string;
  errors?: [status: number, when: string][];
  /** The page has a button that calls it: only for a GET that reads. */
  canTry?: boolean;
  isPage?: boolean;
};

const tokens = { token: 'eyJ…', refreshToken: 'eyJ…' };
const EMAIL = 'ana@example.com';
// As long as the real ones.
const SECRET = 'exemplo-do-secret-que-veio-de-start--------';
const CODE = 'exemplo-do-code-que-veio-no-link-----------';
const PROFILE = {
  programmingLanguage: 'Python',
  knowledge: 'BEGINNER',
  interests: ['ALGORITHMS', 'LOOPS'],
};
const EXPIRED =
  '<code>SOCIAL_LOGIN_EXPIRED</code>: passou do prazo, já foi usado ou não confere. Comece de novo.';
const MANY_LOGINS =
  'Muitas tentativas, também quando um email tem 30 logins recusados em 15 minutos.';
const LINKED =
  '<code>SOCIAL_LOGIN_LINKED</code>: já existe uma conta que entra assim.';
const perMinute = (limit: { default: { limit: number } }) =>
  limit.default.limit;

/**
 * Every public route of the API, except the pages of this site. A test
 * compares the paths and the limits with the controllers, so a route that
 * becomes public, or stops being, has to be written here too.
 */
export const publicRoutes = (): { title: string; routes: PublicRoute[] }[] => [
  {
    title: 'Serviço e textos',
    routes: [
      {
        method: 'GET',
        path: '/health',
        summary: 'Diz se os bancos de dados e o tutor estão no ar.',
        note: '<code>degraded</code> quer dizer que só o tutor está fora. A resposta continua sendo 200.',
        answer: {
          status: 'ok',
          checks: { postgres: 'up', mongo: 'up', tutor: 'up' },
        },
        errors: [
          [503, 'Um banco de dados não responde. O corpo diz qual deles.'],
        ],
        canTry: true,
      },
      {
        method: 'GET',
        path: '/privacy-policy',
        summary: 'A política de privacidade atual, com a versão.',
        answer: {
          version: PRIVACY_POLICY_VERSION,
          sections: [PRIVACY_POLICY_SECTIONS[0]],
        },
        note: 'O exemplo mostra só a primeira seção.',
        canTry: true,
      },
      {
        method: 'GET',
        path: '/app',
        summary: 'Baixa o app para Android.',
        limit: perMinute(APP_DOWNLOAD_RATE_LIMIT),
        answerText: 'Um arquivo APK.',
        errors: [[404, 'O arquivo não está no servidor.']],
      },
    ],
  },
  {
    title: 'Lista do beta',
    routes: [
      {
        method: 'GET',
        path: '/waitlist/consent',
        summary:
          'O texto que a pessoa aceita ao entrar na lista, com a versão.',
        answer: {
          version: WAITLIST_CONSENT_VERSION,
          text: WAITLIST_CONSENT_TEXT,
        },
        canTry: true,
      },
      {
        method: 'POST',
        path: '/waitlist',
        summary: 'Coloca um email na lista do beta.',
        limit: perMinute(WAITLIST_RATE_LIMIT),
        note: 'A resposta é a mesma quando o email já está na lista. <code>name</code> e <code>source</code> são opcionais.',
        request: {
          email: EMAIL,
          name: 'Ana',
          source: 'Um grupo de programação',
          consentVersion: WAITLIST_CONSENT_VERSION,
        },
        status: 202,
        answer: { message: JOINED_MESSAGE },
        errors: [
          [400, 'Um campo está errado, ou a versão do texto não é a atual.'],
        ],
      },
    ],
  },
  {
    title: 'Conta',
    routes: [
      {
        method: 'POST',
        path: '/auth/register',
        summary: 'Cria a conta de um estudante.',
        limit: perMinute(SIGN_UP_RATE_LIMIT),
        note: '<code>knowledge</code> pode ser <code>NOVICE</code>, <code>BEGINNER</code>, <code>MIDDLE</code> ou <code>PROFICIENT</code>. <code>privacyPolicyVersion</code> é a versão que a pessoa aceitou, e precisa ser a atual.',
        request: {
          email: EMAIL,
          username: 'ana.souza',
          password: 'segredo123',
          privacyPolicyVersion: PRIVACY_POLICY_VERSION,
          profile: PROFILE,
        },
        answerText: 'A conta criada, em JSON.',
        errors: [
          [400, 'Um campo está errado.'],
          [409, 'O email, o nome de usuário ou o celular já tem conta.'],
        ],
      },
      {
        method: 'POST',
        path: '/auth/login',
        summary: 'Entra na conta e recebe os dois tokens.',
        limit: perMinute(LOGIN_RATE_LIMIT),
        limitFor: `para cada email em cada endereço, e ${LOGIN_RATE_LIMIT.address.limit} por endereço`,
        note: `O <code>token</code> vale 1 hora. O <code>refreshToken</code> vale ${REFRESH_TOKEN_DAYS} dias.`,
        request: { email: EMAIL, password: 'segredo123' },
        status: 201,
        answer: tokens,
        errors: [
          [404, 'O email ou a senha não confere. A mensagem não diz qual.'],
          [429, MANY_LOGINS],
        ],
      },
      {
        method: 'POST',
        path: '/auth/refresh-token',
        summary: 'Troca o refresh token por um par novo.',
        request: { refreshToken: 'eyJ…' },
        status: 201,
        answer: tokens,
        errors: [
          [
            401,
            '<code>SESSION_ENDED</code>: a senha mudou ou a conta não existe mais. <code>SESSION_EXPIRED</code>: passou do prazo.',
          ],
        ],
      },
      {
        method: 'POST',
        path: '/auth/forgot-password',
        summary: 'Envia por email um link para criar outra senha.',
        limit: perMinute(LOGIN_RATE_LIMIT),
        limitFor: `para cada email em cada endereço, e ${LOGIN_RATE_LIMIT.address.limit} por endereço`,
        note: 'A resposta é a mesma quando o email não tem conta.',
        request: { email: EMAIL },
        status: 202,
        answer: { message: FORGOT_PASSWORD_MESSAGE },
      },
      {
        method: 'POST',
        path: '/auth/reset-password',
        summary: 'Salva a nova senha com o token do link.',
        limit: perMinute(AUTH_RATE_LIMIT),
        request: { token: 'aB3_…', password: 'outra456' },
        status: 204,
        answerText: 'Sem corpo.',
        errors: [
          [
            400,
            `O link é desconhecido, já foi usado ou passou de ${
              resetConfig().ttlMinutes
            } minutos.`,
          ],
        ],
      },
    ],
  },
  {
    title: 'Entrar com Google, GitHub ou Facebook',
    routes: [
      {
        method: 'GET',
        path: '/auth/social',
        summary: 'Diz com quais dos três dá para entrar agora.',
        limit: perMinute(SOCIAL_LOGIN_RATE_LIMIT),
        note: 'A lista fica vazia quando nenhum está ligado no servidor.',
        answer: { providers: ['google', 'github', 'facebook'] },
        canTry: true,
      },
      {
        method: 'POST',
        path: '/auth/social/:provider/start',
        summary: 'Começa a entrada.',
        limit: perMinute(SOCIAL_LOGIN_RATE_LIMIT),
        note: `Troque <code>:provider</code> por <code>google</code>, <code>github</code> ou <code>facebook</code>. Abra <code>url</code> no navegador e guarde <code>secret</code> no app. A pessoa tem ${RETURN_MINUTES} minutos para voltar.`,
        answer: {
          url: 'https://accounts.google.com/o/oauth2/v2/auth?…',
          secret: SECRET,
        },
        errors: [[404, 'Esta forma de entrar não existe ou está desligada.']],
      },
      {
        method: 'GET',
        path: '/auth/social/:provider/callback',
        summary: 'A página que leva a pessoa de volta ao app.',
        limit: perMinute(SOCIAL_LOGIN_RATE_LIMIT),
        note: 'Quem abre esta página é o Google, o GitHub ou o Facebook. Ela chama o app com <code>codex://social-login?code=…</code>, ou com <code>error=cancelled</code> ou <code>error=failed</code>.',
        answerText: 'Uma página em HTML.',
        errors: [[404, 'Esta forma de entrar não existe.']],
      },
      {
        method: 'POST',
        path: '/auth/social/finish',
        summary: 'Troca o código do link pelo próximo passo.',
        limit: perMinute(SOCIAL_LOGIN_RATE_LIMIT),
        note: `O exemplo é de quem ainda não tem conta: siga para <code>register</code>. <code>signed_in</code> traz os dois tokens. <code>account_exists</code> diz que o email já tem conta, e <code>entersWith</code> diz como ela abre: siga para <code>link</code> se a lista tiver <code>password</code>, ou peça para a pessoa entrar de um dos outros jeitos. <code>email</code> pode ser <code>null</code>. O próximo passo precisa acontecer em até ${FINISH_MINUTES} minutos.`,
        request: { secret: SECRET, code: CODE },
        answer: { status: 'new_account', provider: 'google', email: EMAIL },
        errors: [
          [400, 'Um campo está errado.'],
          [410, EXPIRED],
        ],
      },
      {
        method: 'POST',
        path: '/auth/social/link',
        summary: 'Liga a conta que já existe e entra nela.',
        limit: perMinute(AUTH_RATE_LIMIT),
        note: 'Pede a senha da conta que tem o mesmo email.',
        request: { secret: SECRET, password: 'segredo123' },
        answer: tokens,
        errors: [
          [
            403,
            '<code>SOCIAL_LOGIN_NO_PASSWORD</code>: a conta não tem senha.',
          ],
          [404, 'A senha não confere.'],
          [400, 'Um campo está errado.'],
          [409, LINKED],
          [410, EXPIRED],
          [429, MANY_LOGINS],
        ],
      },
      {
        method: 'POST',
        path: '/auth/social/register',
        summary: 'Cria a conta sem senha e entra nela.',
        limit: perMinute(SOCIAL_LOGIN_RATE_LIMIT),
        note: 'Os campos são os de <code>/auth/register</code>, sem a senha e com o <code>secret</code>.',
        request: {
          secret: SECRET,
          email: EMAIL,
          username: 'ana.souza',
          privacyPolicyVersion: PRIVACY_POLICY_VERSION,
          profile: PROFILE,
        },
        answer: tokens,
        errors: [
          [400, 'Um campo está errado.'],
          [
            409,
            `O email, o nome de usuário ou o celular já tem conta. ${LINKED}`,
          ],
          [410, EXPIRED],
        ],
      },
    ],
  },
  {
    title: 'Páginas prontas',
    routes: [
      {
        method: 'GET',
        path: '/privacy',
        summary: 'A política de privacidade como página.',
        isPage: true,
      },
      {
        method: 'GET',
        path: '/delete-account',
        summary: 'Apaga a conta sem o app, com email e senha.',
        isPage: true,
      },
      {
        method: 'GET',
        path: '/reset-password',
        summary: 'A página entre o email de nova senha e o app.',
        note: 'Só funciona com o link que chega no email.',
        answerText: 'Uma página em HTML.',
      },
      {
        method: 'GET',
        path: '/waitlist',
        summary: 'O formulário da lista do beta.',
        isPage: true,
      },
    ],
  },
];
