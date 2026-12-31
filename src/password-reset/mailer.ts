import { Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';

export type Mail = { to: string; subject: string; text: string };

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export const MAILER = Symbol('MAILER');

const NO_SMTP =
  'SMTP_URL is not set: no email is sent, so nobody can reset a password or change their email.';

// Only outside production: the email, with its link, goes to the API log.
export class ConsoleMailer implements Mailer {
  private readonly logger = new Logger('Mail');

  async send(mail: Mail): Promise<void> {
    this.logger.log(`To ${mail.to}: ${mail.subject}\n${mail.text}`);
  }
}

/**
 * A server without SMTP_URL sends no email and says so in its log. The email
 * itself stays out of the log: whoever reads its link can set the password.
 */
export class NoMailer implements Mailer {
  constructor() {
    new Logger('Mail').error(NO_SMTP);
  }

  async send(): Promise<void> {
    throw new Error(NO_SMTP);
  }
}

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    this.transport = createTransport(url);
  }

  async send(mail: Mail): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...mail });
  }
}

// SMTP_URL picks SMTP (Mailpit in compose). Without it, mail is logged on a
// developer's machine and refused in production.
export const makeMailer = (env = process.env): Mailer => {
  if (env.SMTP_URL) {
    return new SmtpMailer(
      env.SMTP_URL,
      env.MAIL_FROM || 'CodeX <no-reply@codex.local>',
    );
  }
  return env.NODE_ENV === 'production' ? new NoMailer() : new ConsoleMailer();
};
