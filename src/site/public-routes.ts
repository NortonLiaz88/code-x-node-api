import {
  APP_DOWNLOAD_RATE_LIMIT,
  AUTH_RATE_LIMIT,
  LOGIN_RATE_LIMIT,
  SIGN_UP_RATE_LIMIT,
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
          profile: {
            programmingLanguage: 'Python',
            knowledge: 'BEGINNER',
            interests: ['ALGORITHMS', 'LOOPS'],
          },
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
          [
            429,
            'Muitas tentativas, também quando um email tem 30 logins recusados em 15 minutos.',
          ],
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
