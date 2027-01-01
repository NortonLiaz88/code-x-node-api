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
    throw Object.assign(new Error(NO_SMTP), { code: 'NO_SMTP' });
  }
}

/**
 * How long each step of sending may take, in milliseconds. The app gives up
 * on a request after 30 seconds, and nodemailer alone would wait minutes for
 * a mail server that doesn't answer. SMTP_URL can set its own.
 */
const SMTP_WAITS = {
  dnsTimeout: 5_000,
  connectionTimeout: 8_000,
  greetingTimeout: 5_000,
  socketTimeout: 10_000,
};

export const withWaits = (url: string): string => {
  const waits = Object.entries(SMTP_WAITS)
    .filter(([name]) => !new RegExp(`[?&]${name}=`).test(url))
    .map(([name, ms]) => `${name}=${ms}`)
    .join('&');
  if (!waits) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${waits}`;
};

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    this.transport = createTransport(withWaits(url));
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
      env.MAIL_FROM || 'CodeXLogi <no-reply@codex.local>',
    );
  }
  return env.NODE_ENV === 'production' ? new NoMailer() : new ConsoleMailer();
};
