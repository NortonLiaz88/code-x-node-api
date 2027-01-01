import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { hashAddress } from 'src/email-change/email-change.code';
import { Mail, Mailer } from './mailer';
import {
  hashToken,
  INVALID_RESET_LINK,
  PasswordResetService,
} from './password-reset.service';
import {
  MailboxCount,
  PasswordResetStore,
  ResetRow,
} from './password-reset.store';

class MemoryStore implements PasswordResetStore {
  users = new Map([[1, { id: 1, email: 'ana@example.com', password: 'old' }]]);
  resets: (ResetRow & { tokenHash: string })[] = [];

  async findUserByEmail(email: string) {
    const user = [...this.users.values()].find((u) => u.email === email);
    return user ? { id: user.id, email: user.email } : null;
  }
  async userExists(userId: number) {
    return this.users.has(userId);
  }
  mails: { id: number; addressHash: string; at: Date }[] = [];
  private ids = 0;
  async replaceToken(
    userId: number,
    tokenHash: string,
    expiresAt: Date,
    { addressHash, now, perHour, perDay }: MailboxCount,
  ) {
    const within = (hours: number) =>
      this.mails.filter(
        (mail) =>
          mail.addressHash === addressHash &&
          mail.at.getTime() > now.getTime() - hours * 60 * 60_000,
      ).length;
    if (within(1) >= perHour || within(24) >= perDay) return null;
    const id = ++this.ids;
    this.mails.push({ id, addressHash, at: now });
    this.resets = this.resets.filter((r) => r.userId !== userId || r.usedAt);
    this.resets.push({
      id: this.resets.length + 1,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      user: { email: this.users.get(userId).email },
    });
    return id;
  }
  async uncount(sentId: number) {
    this.mails = this.mails.filter((mail) => mail.id !== sentId);
  }
  async findToken(tokenHash: string) {
    return this.resets.find((r) => r.tokenHash === tokenHash) ?? null;
  }
  async consumeAndSetPassword(id: number, passwordHash: string, now: Date) {
    const reset = this.resets.find((r) => r.id === id);
    if (!reset || reset.usedAt || reset.expiresAt <= now) return false;
    reset.usedAt = now;
    this.users.get(reset.userId).password = passwordHash;
    return true;
  }
  async setPassword(userId: number, passwordHash: string) {
    this.users.get(userId).password = passwordHash;
  }
}

class MemoryMailer implements Mailer {
  sent: Mail[] = [];
  async send(mail: Mail) {
    this.sent.push(mail);
  }
}

// The email goes after the answer: let it fail.
const settle = () => new Promise((resolve) => setImmediate(resolve));

process.env.JWT_SECRET_KEY ??= 'only-for-this-test';

const setup = (linkBase = 'codex://reset-password') => {
  const store = new MemoryStore();
  const mailer = new MemoryMailer();
  let now = new Date('2026-10-12T12:00:00Z');
  const service = new PasswordResetService(store, mailer, () => now, {
    ttlMinutes: 30,
    linkBase,
  });
  const advance = (minutes: number) => {
    now = new Date(now.getTime() + minutes * 60_000);
  };
  const tokenFromMail = () =>
    /token=([\w-]+)/.exec(mailer.sent[mailer.sent.length - 1].text)[1];
  return { store, mailer, service, advance, tokenFromMail };
};

const invalid = new BadRequestException(INVALID_RESET_LINK);

describe('PasswordResetService', () => {
  it('emails a link and sets the new password once', async () => {
    const { store, mailer, service, tokenFromMail } = setup();

    await service.requestReset(' ana@example.com ');
    const token = tokenFromMail();
    const email = await service.resetPassword(token, 'nova-senha1');

    expect(email).toBe('ana@example.com');
    expect(mailer.sent[0].to).toBe('ana@example.com');
    expect(mailer.sent[0].text).toContain('30 minutos');
    expect(store.resets[0].tokenHash).toBe(hashToken(token));
    expect(store.resets[0].tokenHash).not.toBe(token);
    expect(
      await bcrypt.compare('nova-senha1', store.users.get(1).password),
    ).toBe(true);
  });

  it.each([
    ['codex://reset-password', 'codex://reset-password?token='],
    [
      'https://api.example.com/reset-password',
      'https://api.example.com/reset-password#token=',
    ],
  ])('sends a link that starts with %s', async (base, start) => {
    const { mailer, service, tokenFromMail } = setup(base);

    await service.requestReset('ana@example.com');

    expect(mailer.sent[0].text).toContain(`: ${start}${tokenFromMail()}\n`);
  });

  it('rejects a link used twice', async () => {
    const { service, tokenFromMail } = setup();
    await service.requestReset('ana@example.com');
    const token = tokenFromMail();
    await service.resetPassword(token, 'nova-senha1');

    await expect(service.resetPassword(token, 'outra-senha2')).rejects.toEqual(
      invalid,
    );
  });

  it('rejects an expired link', async () => {
    const { store, service, advance, tokenFromMail } = setup();
    await service.requestReset('ana@example.com');
    advance(30);

    await expect(
      service.resetPassword(tokenFromMail(), 'nova-senha1'),
    ).rejects.toEqual(invalid);
    expect(store.users.get(1).password).toBe('old');
  });

  it('rejects an unknown token', async () => {
    const { service } = setup();

    await expect(
      service.resetPassword('inventado', 'nova-senha1'),
    ).rejects.toEqual(invalid);
  });

  it('keeps only the newest link working', async () => {
    const { service, tokenFromMail } = setup();
    await service.requestReset('ana@example.com');
    const first = tokenFromMail();
    await service.requestReset('ana@example.com');

    await expect(service.resetPassword(first, 'nova-senha1')).rejects.toEqual(
      invalid,
    );
    await service.resetPassword(tokenFromMail(), 'nova-senha1');
  });

  it('sends one mailbox 5 links in an hour, and the last one still works', async () => {
    const { store, mailer, service, tokenFromMail } = setup();
    for (let n = 0; n < 5; n++) await service.requestReset('ana@example.com');
    const last = tokenFromMail();

    // The same answer as always: it doesn't say who has an account.
    await expect(
      service.requestReset('ana@example.com'),
    ).resolves.toBeUndefined();

    expect(mailer.sent).toHaveLength(5);
    expect(JSON.stringify(store.mails)).not.toContain('ana@');
    await service.resetPassword(last, 'nova-senha1');
  });

  it('sends one mailbox 10 links in a day', async () => {
    const { mailer, service, advance } = setup();
    for (let n = 0; n < 12; n++) {
      await service.requestReset('ana@example.com');
      advance(61);
    }
    expect(mailer.sent).toHaveLength(10);

    advance(24 * 60);
    await service.requestReset('ana@example.com');
    expect(mailer.sent).toHaveLength(11);
  });

  it('sends nothing for an unknown email, without saying so', async () => {
    const { store, mailer, service } = setup();

    await expect(
      service.requestReset('ninguem@example.com'),
    ).resolves.toBeUndefined();
    expect(mailer.sent).toEqual([]);
    expect(store.resets).toEqual([]);
  });

  it('answers normally when the email fails to send', async () => {
    const { mailer, service } = setup();
    mailer.send = () => Promise.reject(new Error('smtp down'));

    await expect(
      service.requestReset('ana@example.com'),
    ).resolves.toBeUndefined();
  });

  it('counts no link that failed, and keeps the address out of the log', async () => {
    const { mailer, service, store } = setup();
    const logged: unknown[] = [];
    jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((...args) => void logged.push(...args));
    mailer.send = ({ to }) =>
      Promise.reject(
        Object.assign(new Error(`550 <${to}> refused`), { code: 'EENVELOPE' }),
      );

    for (let n = 0; n < 6; n++) {
      await service.requestReset('ana@example.com');
      await settle();
    }

    expect(store.mails).toEqual([]);
    expect(logged).toHaveLength(6);
    expect(logged[0]).toContain('EENVELOPE');
    expect(JSON.stringify(logged)).not.toContain('@');
  });

  it('does not wait for the email, which would tell who has an account', async () => {
    const { mailer, service } = setup();
    mailer.send = () => new Promise(() => undefined);

    await expect(
      service.requestReset('ana@example.com'),
    ).resolves.toBeUndefined();
  });

  // Anyone can ask for a link to anyone's address.
  it('counts links apart from the codes of an email change', async () => {
    const { service, store } = setup();

    await service.requestReset('ana@example.com');

    expect(store.mails[0].addressHash).toBe(
      hashAddress('ana@example.com', 'link'),
    );
    expect(store.mails[0].addressHash).not.toBe(hashAddress('ana@example.com'));
  });

  it('lets an admin set a password, and says when the user is missing', async () => {
    const { store, service } = setup();

    await service.adminSetPassword(1, 'pelo-admin3');
    await expect(service.adminSetPassword(9, 'x12345')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(
      await bcrypt.compare('pelo-admin3', store.users.get(1).password),
    ).toBe(true);
  });
});

describe('reset password body', () => {
  it('asks for the same password rule as login', async () => {
    const { plainToInstance } = await import('class-transformer');
    const { validate } = await import('class-validator');
    const { ResetPasswordDto } = await import('./dto/password-reset.dto');
    const check = async (password: string) =>
      (
        await validate(
          plainToInstance(ResetPasswordDto, { token: 't', password }),
        )
      ).length;

    expect(await check('semnumero')).toBe(1);
    expect(await check('a1')).toBe(1);
    expect(await check('senha1')).toBe(0);
  });
});
