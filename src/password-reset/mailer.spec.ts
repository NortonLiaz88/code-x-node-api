import { Logger } from '@nestjs/common';
import { ConsoleMailer, makeMailer, SmtpMailer, withWaits } from './mailer';

const mail = {
  to: 'ana@example.com',
  subject: 'Redefinir sua senha no CodeXLogi',
  text: 'codex://reset-password?token=the-token',
};

describe('makeMailer', () => {
  afterEach(() => jest.restoreAllMocks());

  const logged = () => {
    const lines: unknown[] = [];
    for (const level of ['log', 'warn', 'error', 'debug'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => void lines.push(...args));
    }
    return lines;
  };

  it('sends by SMTP when there is a server for it', () => {
    const SMTP_URL = 'smtp://localhost:1025';

    expect(makeMailer({ SMTP_URL })).toBeInstanceOf(SmtpMailer);
    expect(makeMailer({ SMTP_URL, NODE_ENV: 'production' })).toBeInstanceOf(
      SmtpMailer,
    );
  });

  it('waits less for a mail server than the app waits for an answer', () => {
    const mailer = makeMailer({ SMTP_URL: 'smtp://u:p@mail.example:587' });

    const { options } = (mailer as any).transport;

    expect(options).toMatchObject({
      host: 'mail.example',
      auth: { user: 'u', pass: 'p' },
      dnsTimeout: 5000,
      connectionTimeout: 8000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
    const APP_WAITS = 30_000;
    expect(
      options.dnsTimeout +
        options.connectionTimeout +
        options.greetingTimeout +
        options.socketTimeout,
    ).toBeLessThan(APP_WAITS);
  });

  it('keeps what SMTP_URL already says', () => {
    const url = withWaits('smtp://mail.example?socketTimeout=60000');

    expect(url).toContain('?socketTimeout=60000&');
    expect(url.match(/socketTimeout/g)).toHaveLength(1);
    expect(url).toContain('connectionTimeout=8000');
  });

  it("writes the email in the log on a developer's machine", async () => {
    const lines = logged();
    const mailer = makeMailer({});

    await mailer.send(mail);

    expect(mailer).toBeInstanceOf(ConsoleMailer);
    expect(lines.join('\n')).toContain('the-token');
  });

  it('never writes a reset link in the log of a server', async () => {
    const lines = logged();
    const mailer = makeMailer({ NODE_ENV: 'production' });

    await expect(mailer.send(mail)).rejects.toThrow('SMTP_URL is not set');

    expect(lines.join('\n')).toContain('SMTP_URL is not set');
    expect(lines.join('\n')).not.toMatch(/the-token|ana@example.com/);
  });
});
