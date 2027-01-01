import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, SocialProvider } from '@prisma/client';
import { GetSessionAccountRepository } from 'src/data/protocols/db/authentication/db-get-session-account';
import { TokenGenerator } from 'src/data/protocols/cryptography/token-generator';
import { AuthToken } from 'src/domain/models/auth-token';
import { hasPassword } from 'src/infra/cryptography/no-password';
import { newSession } from 'src/infra/cryptography/session';
import { AccountAttempts } from 'src/infra/http/security/account-attempts';
import { mailErrorCode } from 'src/mail/mail-error';
import { supportEmail } from 'src/mail/support';
import { AuthService } from 'src/main/usecases/auth/auth.service';
import { MAILER, Mailer } from 'src/password-reset/mailer';
import { UserService } from 'src/service/user/user.service';
import { SocialRegisterDto } from './dto/social-login.dto';
import { SocialProviders } from './providers';
import {
  FINISH_MINUTES,
  RETURN_MINUTES,
  SocialLoginConfig,
  callbackUrl,
} from './social-login.config';
import { hashSecret, newSecret, verifierFor } from './social-login.secrets';
import { FinishedAttempt, SocialLoginStore } from './social-login.store';

export const SOCIAL_LOGIN_EXPIRED = 'SOCIAL_LOGIN_EXPIRED';
export const SOCIAL_LOGIN_LINKED = 'SOCIAL_LOGIN_LINKED';
export const SOCIAL_LOGIN_NO_PASSWORD = 'SOCIAL_LOGIN_NO_PASSWORD';

/** What the student reads; the app shows these as they are. */
export const SOCIAL_LOGIN_MESSAGES = {
  off: 'Esta forma de entrar não está disponível agora.',
  expired: 'O tempo para entrar acabou. Comece de novo.',
  linked: 'Já existe uma conta que entra assim. Comece de novo para entrar.',
  noPassword: 'Esta conta não tem senha. Entre do jeito que você usa nela.',
} as const;

export const PROVIDER_NAMES: Record<SocialProvider, string> = {
  google: 'Google',
  github: 'GitHub',
  facebook: 'Facebook',
};

/** Where the trip ended: what the page after the provider tells the app. */
export type Return = { code: string } | { error: 'cancelled' | 'failed' };

export type WayIn = 'password' | SocialProvider;

/** What the app does next. */
export type FinishResult =
  | ({ status: 'signed_in' } & AuthToken)
  | {
      status: 'account_exists';
      provider: SocialProvider;
      email: string;
      entersWith: WayIn[];
    }
  | { status: 'new_account'; provider: SocialProvider; email: string | null };

const body = (statusCode: number, error: string, message: string) => ({
  statusCode,
  error,
  message,
});

const expired = () =>
  new GoneException(
    body(410, SOCIAL_LOGIN_EXPIRED, SOCIAL_LOGIN_MESSAGES.expired),
  );

@Injectable()
export class SocialLoginService {
  private readonly logger = new Logger(SocialLoginService.name);

  constructor(
    private readonly store: SocialLoginStore,
    private readonly providers: SocialProviders,
    private readonly auth: AuthService,
    private readonly users: UserService,
    private readonly attempts: AccountAttempts,
    private readonly accounts: GetSessionAccountRepository,
    private readonly tokens: TokenGenerator,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly config: SocialLoginConfig,
    private readonly now: () => Date = () => new Date(),
  ) {}

  available(): SocialProvider[] {
    return Object.values(SocialProvider).filter(
      (provider) => this.config.keys[provider],
    );
  }

  private trip(provider: SocialProvider, state: string) {
    const keys = this.config.keys[provider];
    if (!keys) throw new NotFoundException(SOCIAL_LOGIN_MESSAGES.off);
    return {
      keys,
      redirectUri: callbackUrl(this.config.publicUrl, provider),
      verifier: verifierFor(state),
    };
  }

  private in(minutes: number): Date {
    return new Date(this.now().getTime() + minutes * 60_000);
  }

  /**
   * `state` travels with the browser and `secret` stays in the app. Coming
   * back needs both sides: a link someone else sends, or an app that listens
   * to codex:// links, has only one of them.
   */
  async start(provider: SocialProvider) {
    const [state, secret] = [newSecret(), newSecret()];
    const url = this.providers.authorizeUrl(
      provider,
      state,
      this.trip(provider, state),
    );
    await this.store.open(
      provider,
      hashSecret(state),
      hashSecret(secret),
      this.in(RETURN_MINUTES),
    );
    return { url, secret };
  }

  /** The browser came back from the provider. Never throws. */
  async comeBack(
    provider: SocialProvider,
    query: { state?: unknown; code?: unknown; error?: unknown },
  ): Promise<Return> {
    const { state, code, error } = query;
    if (error === 'access_denied') return { error: 'cancelled' };
    if (typeof state !== 'string' || typeof code !== 'string') {
      return { error: 'failed' };
    }
    try {
      const trip = this.trip(provider, state);
      if (
        !(await this.store.isWaiting(provider, hashSecret(state), this.now()))
      )
        return { error: 'failed' };
      const account = await this.providers.account(provider, code, trip);
      const appCode = newSecret();
      const saved = await this.store.returned(
        provider,
        hashSecret(state),
        account,
        hashSecret(appCode),
        this.now(),
      );
      return saved ? { code: appCode } : { error: 'failed' };
    } catch (err) {
      // Only the kind of failure: the request itself holds the secrets.
      const reason =
        err?.response?.status ?? err?.code ?? err?.name ?? 'unknown';
      this.logger.error(`Sign-in with ${provider} failed: ${reason}`);
      return { error: 'failed' };
    }
  }

  async finish(secret: string, code: string): Promise<FinishResult> {
    const attempt = await this.store.finish(
      hashSecret(secret),
      hashSecret(code),
      this.now(),
      this.in(FINISH_MINUTES),
    );
    if (!attempt) throw expired();
    const { provider, providerUserId, email } = attempt;

    const owner = await this.store.ownerOf(provider, providerUserId);
    if (owner !== null) {
      await this.store.discard(attempt.id);
      return { status: 'signed_in', ...(await this.session(owner)) };
    }

    // The same email is not enough to open an account: sign-up checks no
    // email, so it may be someone else's. Its password is asked once.
    const account = email && (await this.store.accountWithEmail(email));
    if (account) {
      return {
        status: 'account_exists',
        provider,
        email: account.email,
        entersWith: [
          ...(hasPassword(account.password) ? (['password'] as const) : []),
          ...account.socialLogins.map((login) => login.provider),
        ],
      };
    }
    return { status: 'new_account', provider, email };
  }

  private async finished(secret: string): Promise<FinishedAttempt> {
    const attempt = await this.store.finished(hashSecret(secret), this.now());
    if (!attempt) throw expired();
    return attempt;
  }

  /** Links to the account with the same email, with that account's password. */
  async link(secret: string, password: string, ip?: string) {
    const attempt = await this.finished(secret);
    const account =
      attempt.email && (await this.store.accountWithEmail(attempt.email));
    if (!account) throw expired();
    if (!hasPassword(account.password)) {
      throw new ForbiddenException(
        body(403, SOCIAL_LOGIN_NO_PASSWORD, SOCIAL_LOGIN_MESSAGES.noPassword),
      );
    }
    const session = await this.attempts.login(account.email, ip, () =>
      this.auth.loginWithCredentials({ email: account.email, password }),
    );
    try {
      if (!(await this.store.link(attempt, account.id, this.now()))) {
        throw expired();
      }
    } catch (err) {
      throw this.linkedMeanwhile(err);
    }
    // Not waited for, like every notice.
    void this.tellLinked(account.email, attempt.provider);
    return session;
  }

  async register({ secret, ...data }: SocialRegisterDto) {
    const attempt = await this.finished(secret);
    if (!(await this.store.claim(attempt.id, this.now()))) throw expired();
    let userId: number;
    try {
      const user = await this.users.createUser(data, {
        provider: attempt.provider,
        providerUserId: attempt.providerUserId,
      });
      userId = user.id;
    } catch (err) {
      await this.store.release(attempt.id);
      throw this.linkedMeanwhile(err);
    }
    await this.store.discard(attempt.id);
    return this.session(userId);
  }

  // Two trips of one provider's account, finished together.
  private linkedMeanwhile(err: unknown): unknown {
    const taken =
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002' &&
      [err.meta?.target ?? []].flat().includes('providerUserId');
    return taken
      ? new ConflictException(
          body(409, SOCIAL_LOGIN_LINKED, SOCIAL_LOGIN_MESSAGES.linked),
        )
      : err;
  }

  private async session(userId: number): Promise<AuthToken> {
    const account = await this.accounts.getSessionAccount(userId);
    if (!account) throw expired();
    const { id, role, profile, tokenVersion } = account;
    return this.tokens.generate(
      { id, role, profile },
      newSession(tokenVersion, this.now()),
    );
  }

  private async tellLinked(to: string, provider: SocialProvider) {
    const name = PROVIDER_NAMES[provider];
    try {
      await this.mailer.send({
        to,
        subject: `Sua conta no CodeXLogi agora abre com o ${name}`,
        text: [
          'Olá!',
          '',
          `A partir de agora, você pode entrar no CodeXLogi com o ${name}.`,
          'Seu email e sua senha continuam funcionando.',
          '',
          'Se não foi você, abra o app e toque em "Esqueci minha senha".',
          `Ao criar uma nova senha, o ${name} deixa de abrir a sua conta.`,
          `Se precisar de ajuda, escreva para ${supportEmail()}.`,
        ].join('\n'),
      });
    } catch (err) {
      this.logger.error(
        `Notice of a linked login failed: ${mailErrorCode(err)}`,
      );
    }
  }

  /** What came from a provider is not kept after its trip. */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async forgetOld(): Promise<void> {
    try {
      await this.store.forget(this.now());
    } catch (err) {
      this.logger.error(`Old sign-in attempts not deleted: ${err}`);
    }
  }
}
