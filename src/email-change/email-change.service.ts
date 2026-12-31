import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MAILER, Mailer } from 'src/password-reset/mailer';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import {
  AccessClaims,
  assertCurrentSession,
} from 'src/main/usecases/auth/current-session';
import { fieldConflict, takenField } from 'src/main/dto/error/field-errors';
import { mailErrorCode } from 'src/mail/mail-error';
import { supportEmail } from 'src/mail/support';
import {
  hashAddress,
  hashCode,
  maskEmail,
  newCode,
  sameAddress,
  sameHash,
} from './email-change.code';
import { emailChangeConfig } from './email-change.config';
import {
  changedEmailToNew,
  changedEmailToOld,
  codeEmail,
} from './email-change.emails';
import { EMAIL_CHANGE_STORE, EmailChangeStore } from './email-change.store';

export const EMAIL_CODE_LIMIT = 'EMAIL_CODE_LIMIT';
export const EMAIL_NOT_SENT = 'EMAIL_NOT_SENT';

/** What the student reads; the app shows these as they are. */
export const EMAIL_CHANGE_MESSAGES = {
  sameEmail: 'Este já é o email da sua conta.',
  hourLimit:
    'Você já pediu muitos códigos. Espere uma hora e peça outro código.',
  dayLimit:
    'Você já pediu muitos códigos hoje. Espere 24 horas e peça outro código.',
  // Added to the two above when it is so.
  stillWorks: 'O último código que enviamos ainda vale.',
  notSent:
    'Não conseguimos enviar o email com o código. Seu email não mudou. Tente de novo mais tarde.',
  noCode: 'Este código não vale mais. Peça outro código.',
  noTriesLeft:
    'Este código foi tentado 5 vezes e não vale mais. Peça outro código.',
  wrongLastTry:
    'O código não confere. Este código não vale mais. Peça outro código.',
  wrong: (triesLeft: number) =>
    triesLeft === 1
      ? 'O código não confere. Você pode tentar mais 1 vez.'
      : `O código não confere. Você pode tentar mais ${triesLeft} vezes.`,
} as const;

/** A 400 next to one field, shaped like the validator's. */
const fieldError = (field: string, message: string) =>
  new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: [message],
    fields: [{ field, message }],
  });

/** What the app needs to show the second step. */
export type PendingEmailChange = {
  /** The new email that was asked for. */
  email: string;
  /** The current email, masked: where the code went. */
  sentTo: string;
  /** When the code stops working. */
  expiresAt: Date;
};

@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    @Inject(EMAIL_CHANGE_STORE) private readonly store: EmailChangeStore,
    @Inject(MAILER) private readonly mailer: Mailer,
    // Only to read the account again for a session that may be over.
    private readonly prisma: PrismaClientService | null = null,
    private readonly now: () => Date = () => new Date(),
    private readonly config = emailChangeConfig(),
    private readonly makeCode: () => string = newCode,
  ) {}

  private async account(userId: number, token?: AccessClaims) {
    if (token) await assertCurrentSession(this.prisma, token);
    const user = await this.store.findUser(userId);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Sends a code to the account's current email, so holding the phone's
   * session is not enough to move the account to another address.
   */
  async request(
    userId: number,
    email: string,
    token?: AccessClaims,
  ): Promise<PendingEmailChange> {
    const user = await this.account(userId, token);
    const newEmail = email.trim();
    if (sameAddress(newEmail, user.email)) {
      throw fieldError('email', EMAIL_CHANGE_MESSAGES.sameEmail);
    }
    if (await this.store.emailTaken(newEmail, userId)) {
      throw fieldConflict([takenField('email')]);
    }

    const now = this.now();
    const code = this.makeCode();
    const expiresAt = new Date(now.getTime() + this.config.ttlMinutes * 60_000);
    const opened = await this.store.open({
      userId,
      newEmail,
      codeHash: hashCode(code, userId, newEmail),
      expiresAt,
      addressHash: hashAddress(user.email),
      now,
      perHour: this.config.perHour,
      perDay: this.config.perDay,
    });
    if (opened === 'hour' || opened === 'day') {
      const { hourLimit, dayLimit, stillWorks } = EMAIL_CHANGE_MESSAGES;
      const wait = opened === 'hour' ? hourLimit : dayLimit;
      const live = await this.working(userId);
      const same = live && sameAddress(live.newEmail, newEmail);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: EMAIL_CODE_LIMIT,
          message: same ? `${wait} ${stillWorks}` : wait,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      await this.mailer.send(
        codeEmail(user.email, newEmail, code, this.config.ttlMinutes),
      );
    } catch (err) {
      // A code nobody received must not stay alive, or count as sent.
      await this.store.drop(opened);
      this.logger.error(
        `Email change code for user ${userId} not sent: ${mailErrorCode(err)}`,
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: EMAIL_NOT_SENT,
        message: EMAIL_CHANGE_MESSAGES.notSent,
      });
    }
    return { email: newEmail, sentTo: maskEmail(user.email), expiresAt };
  }

  /** The account's request whose code can still be typed. */
  private async working(userId: number) {
    const live = await this.store.findLive(userId);
    return live &&
      live.expiresAt > this.now() &&
      live.attempts < this.config.maxAttempts
      ? live
      : null;
  }

  /** The request whose code still works, so the app can show its step again. */
  async pending(
    userId: number,
    token?: AccessClaims,
  ): Promise<PendingEmailChange | null> {
    const user = await this.account(userId, token);
    const live = await this.working(userId);
    if (!live) return null;
    return {
      email: live.newEmail,
      sentTo: maskEmail(user.email),
      expiresAt: live.expiresAt,
    };
  }

  /**
   * Changes the email with the code. The other sessions end, the one that
   * typed the code stays, and both addresses are told.
   */
  async confirm(
    userId: number,
    code: string,
    token?: AccessClaims,
  ): Promise<{ email: string }> {
    const user = await this.account(userId, token);
    const now = this.now();
    const live = await this.store.findLive(userId);
    if (!live || live.expiresAt <= now) {
      throw fieldError('code', EMAIL_CHANGE_MESSAGES.noCode);
    }

    // The try is counted before the code is looked at.
    const { maxAttempts } = this.config;
    const attempts = await this.store.countTry(live.id, now, maxAttempts);
    if (attempts === null) {
      throw fieldError(
        'code',
        live.attempts >= maxAttempts
          ? EMAIL_CHANGE_MESSAGES.noTriesLeft
          : EMAIL_CHANGE_MESSAGES.noCode,
      );
    }
    if (!sameHash(hashCode(code, userId, live.newEmail), live.codeHash)) {
      const triesLeft = maxAttempts - attempts;
      throw fieldError(
        'code',
        triesLeft > 0
          ? EMAIL_CHANGE_MESSAGES.wrong(triesLeft)
          : EMAIL_CHANGE_MESSAGES.wrongLastTry,
      );
    }

    const result = await this.store.confirm({
      requestId: live.id,
      userId,
      newEmail: live.newEmail,
      keepSessionId: token?.sid,
      now,
    });
    if (result === 'taken') throw fieldConflict([takenField('email')]);
    if (result === 'gone') {
      throw fieldError('code', EMAIL_CHANGE_MESSAGES.noCode);
    }

    // Not waited for: the email already changed, and a slow mail server
    // must not make the app read that as a failure.
    void this.tellBoth(userId, user.email, live.newEmail);
    return { email: live.newEmail };
  }

  // The email already changed: a notice that fails changes nothing. Never
  // throws.
  private async tellBoth(userId: number, oldEmail: string, newEmail: string) {
    const support = supportEmail();
    const notices = [
      changedEmailToOld(oldEmail, newEmail, support),
      changedEmailToNew(newEmail, maskEmail(oldEmail), support),
    ];
    for (const notice of notices) {
      try {
        await this.mailer.send(notice);
      } catch (err) {
        this.logger.error(
          `Notice of the new email of user ${userId} not sent: ${mailErrorCode(err)}`,
        );
      }
    }
  }

  /** Old requests and counts hold an address: they are not kept. */
  @Cron(CronExpression.EVERY_HOUR)
  async forgetOld(): Promise<void> {
    try {
      await this.store.forget(
        new Date(this.now().getTime() - this.config.keepMs),
      );
    } catch (err) {
      this.logger.error(`Old email change requests not deleted: ${err}`);
    }
  }
}
