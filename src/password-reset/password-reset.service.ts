import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { hashAddress } from 'src/email-change/email-change.code';
import { emailChangeConfig } from 'src/email-change/email-change.config';
import { mailErrorCode } from 'src/mail/mail-error';
import { MAILER, Mailer } from './mailer';
import { resetConfig, resetLink } from './password-reset.config';
import {
  PASSWORD_RESET_STORE,
  PasswordResetStore,
} from './password-reset.store';

export const INVALID_RESET_LINK =
  'Este link de redefinição é inválido ou expirou. Peça um novo.';

export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const resetEmail = (link: string, ttlMinutes: number) =>
  [
    'Olá!',
    '',
    'Recebemos um pedido para redefinir a sua senha no CodeXLogi.',
    `Abra este link no celular em que o app está instalado: ${link}`,
    '',
    `O link vale por ${ttlMinutes} minutos e só pode ser usado uma vez.`,
    'Se não foi você que pediu, ignore este email. Sua senha continua a mesma.',
  ].join('\n');

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @Inject(PASSWORD_RESET_STORE) private readonly store: PasswordResetStore,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly now: () => Date = () => new Date(),
    private readonly config = resetConfig(),
  ) {}

  // Same outcome whether or not the email belongs to someone.
  async requestReset(email: string): Promise<void> {
    const user = await this.store.findUserByEmail(email.trim());
    if (!user) return;

    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const expiresAt = new Date(now.getTime() + this.config.ttlMinutes * 60_000);
    const { perHour, perDay } = emailChangeConfig();
    const sentId = await this.store.replaceToken(
      user.id,
      hashToken(token),
      expiresAt,
      { addressHash: hashAddress(user.email, 'link'), now, perHour, perDay },
    );
    // Nobody can use CodeXLogi to fill a mailbox. The link that was sent before
    // still works, and the answer is the same as always.
    if (sentId === null) return;

    // Not waited for: an answer that takes longer would tell who has an
    // account, and a slow mail server would look like a failure in the app.
    void this.sendLink(user, token, sentId);
  }

  // Never throws.
  private async sendLink(
    user: { id: number; email: string },
    token: string,
    sentId: number,
  ): Promise<void> {
    const link = resetLink(this.config.linkBase, token);
    try {
      await this.mailer.send({
        to: user.email,
        subject: 'Redefinir sua senha no CodeXLogi',
        text: resetEmail(link, this.config.ttlMinutes),
      });
    } catch (err) {
      this.logger.error(
        `Reset email to user ${user.id} failed: ${mailErrorCode(err)}`,
      );
      await this.store
        .uncount(sentId)
        .catch(() => this.logger.error('A failed reset email stays counted'));
    }
  }

  /** Answers the email of the account. */
  async resetPassword(token: string, password: string): Promise<string> {
    const now = this.now();
    const reset = await this.store.findToken(hashToken(token));
    if (!reset || reset.usedAt || reset.expiresAt <= now) {
      throw new BadRequestException(INVALID_RESET_LINK);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const done = await this.store.consumeAndSetPassword(
      reset.id,
      passwordHash,
      now,
    );
    if (!done) throw new BadRequestException(INVALID_RESET_LINK);
    return reset.user.email;
  }

  // Admin fallback when the student can't reach their email.
  async adminSetPassword(userId: number, password: string): Promise<void> {
    if (!(await this.store.userExists(userId))) {
      throw new NotFoundException('User Not Found');
    }
    await this.store.setPassword(userId, await bcrypt.hash(password, 10));
  }
}
