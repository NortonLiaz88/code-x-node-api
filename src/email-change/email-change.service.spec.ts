import { Logger } from '@nestjs/common';
import { Mail, Mailer, NoMailer } from 'src/password-reset/mailer';
import { hashAddress, hashCode } from './email-change.code';
import { emailChangeConfig } from './email-change.config';
import {
  EMAIL_CHANGE_MESSAGES,
  EmailChangeService,
} from './email-change.service';
import {
  Confirmation,
  EmailChangeRow,
  EmailChangeStore,
  NewRequest,
  OpenedRequest,
} from './email-change.store';

type Row = EmailChangeRow & {
  userId: number;
  usedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
};

const HOUR = 60 * 60_000;

// What the Prisma store does, in memory. Each call gives way first, as a
// query would, so requests started together really interleave.
class MemoryStore implements EmailChangeStore {
  users = new Map([
    [1, { id: 1, email: 'ana@example.com', tokenVersion: 0, kept: null }],
    [2, { id: 2, email: 'bia@example.com', tokenVersion: 0, kept: null }],
  ]);
  rows: Row[] = [];
  sent: { id: number; addressHash: string; createdAt: Date }[] = [];
  resetLinks = new Set<number>([1]);
  private ids = 0;

  private live = (userId: number) =>
    this.rows.filter((r) => r.userId === userId && !r.usedAt && !r.endedAt);

  async findUser(userId: number) {
    await null;
    const user = this.users.get(userId);
    return user ? { id: user.id, email: user.email } : null;
  }
  async emailTaken(email: string, exceptUserId: number) {
    await null;
    return [...this.users.values()].some(
      (u) =>
        u.id !== exceptUserId && u.email.toLowerCase() === email.toLowerCase(),
    );
  }
  async open(request: NewRequest): Promise<OpenedRequest | 'hour' | 'day'> {
    await null;
    const { userId, addressHash, now } = request;
    const within = (ms: number) => (row: { createdAt: Date }) =>
      row.createdAt.getTime() > now.getTime() - ms;
    const own = this.rows.filter((r) => r.userId === userId);
    const mailbox = this.sent.filter((s) => s.addressHash === addressHash);
    const most = (ms: number) =>
      Math.max(
        own.filter(within(ms)).length,
        mailbox.filter(within(ms)).length,
      );
    if (most(24 * HOUR) >= request.perDay) return 'day';
    if (most(HOUR) >= request.perHour) return 'hour';
    this.live(userId).forEach((row) => (row.endedAt = now));
    const row: Row = {
      id: ++this.ids,
      userId,
      newEmail: request.newEmail,
      codeHash: request.codeHash,
      expiresAt: request.expiresAt,
      attempts: 0,
      usedAt: null,
      endedAt: null,
      createdAt: now,
    };
    this.rows.push(row);
    const sent = { id: ++this.ids, addressHash, createdAt: now };
    this.sent.push(sent);
    return { requestId: row.id, sentId: sent.id, userId, now };
  }
  async drop({ requestId, sentId, userId, now }: OpenedRequest) {
    await null;
    this.rows = this.rows.filter((r) => r.id !== requestId);
    this.sent = this.sent.filter((s) => s.id !== sentId);
    if (this.live(userId).length) return;
    this.rows
      .filter((r) => r.userId === userId && !r.usedAt && r.endedAt === now)
      .forEach((row) => (row.endedAt = null));
  }
  async findLive(userId: number) {
    await null;
    const [row] = this.live(userId).slice(-1);
    return row ? { ...row } : null;
  }
  async countTry(requestId: number, now: Date, max: number) {
    await null;
    // Read and written with nothing in between, as one SQL statement is.
    const row = this.rows.find((r) => r.id === requestId);
    if (
      !row ||
      row.usedAt ||
      row.endedAt ||
      row.expiresAt <= now ||
      row.attempts >= max
    ) {
      return null;
    }
    row.attempts += 1;
    const { attempts } = row;
    await null;
    return attempts;
  }
  async confirm({
    requestId,
    userId,
    newEmail,
    keepSessionId,
    now,
  }: Confirmation) {
    await null;
    const row = this.rows.find((r) => r.id === requestId);
    if (!row || row.usedAt || row.endedAt || row.expiresAt <= now) {
      return 'gone' as const;
    }
    // Used in the same step that checked it, as the store's UPDATE does.
    row.usedAt = now;
    if (await this.emailTaken(newEmail, userId)) {
      row.usedAt = null;
      row.endedAt = now;
      return 'taken' as const;
    }
    const user = this.users.get(userId);
    user.email = newEmail;
    user.tokenVersion += 1;
    user.kept = keepSessionId ?? null;
    this.resetLinks.delete(userId);
    return 'changed' as const;
  }
  async forget(before: Date) {
    this.rows = this.rows.filter((r) => r.createdAt >= before);
    this.sent = this.sent.filter((s) => s.createdAt >= before);
  }
}

class MemoryMailer implements Mailer {
  sent: Mail[] = [];
  failing = false;
  async send(mail: Mail) {
    if (this.failing) throw new Error(`550 <${mail.to}> refused`);
    this.sent.push(mail);
  }
}

// The notices go after the answer: let them out.
const settle = () => new Promise((resolve) => setImmediate(resolve));

const NEW = 'ana.nova@example.com';
const CODE = '482913';
const WRONG = '000000';

const setup = (mailer: Mailer & { sent?: Mail[] } = new MemoryMailer()) => {
  const store = new MemoryStore();
  let now = new Date('2027-01-02T15:00:00Z');
  const codes = [CODE, '111111', '222222', '333333', '444444', '555555'];
  let made = 0;
  const service = new EmailChangeService(
    store,
    mailer,
    null,
    () => now,
    emailChangeConfig(),
    () => codes[made++ % codes.length],
  );
  const advance = (minutes: number) => {
    now = new Date(now.getTime() + minutes * 60_000);
  };
  return { store, mailer: mailer as MemoryMailer, service, advance };
};

const problem = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (err) {
    return (err as any).getResponse();
  }
  throw new Error('expected a refusal');
};

const codeProblem = (message: string) => ({
  statusCode: 400,
  fields: [{ field: 'code', message }],
});

beforeAll(() => {
  process.env.JWT_SECRET_KEY ??= 'a-test-secret';
  // The failures below are logged on purpose.
  Logger.overrideLogger(false);
});
afterAll(() => Logger.overrideLogger(undefined));

describe('EmailChangeService.request', () => {
  it('sends the code to the current email, not to the new one', async () => {
    const { service, mailer } = setup();

    await service.request(1, NEW);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe('ana@example.com');
  });

  it('says in the email what was asked, the new address, how long, and what to do', async () => {
    const { service, mailer } = setup();

    await service.request(1, NEW);

    const { text } = mailer.sent[0];
    expect(text).toContain('trocar o email da sua conta no CodeXLogi');
    expect(text).toContain(`Novo email: ${NEW}`);
    expect(text).toContain(`Código: ${CODE}`);
    expect(text).toContain('vale por 15 minutos');
    expect(text).toContain('Se não foi você que pediu, ignore este email');
    expect(text).toContain('troque a sua senha');
  });

  it('answers when the code stops working and the current email, masked', async () => {
    const { service } = setup();

    await expect(service.request(1, ` ${NEW} `)).resolves.toEqual({
      email: NEW,
      sentTo: 'a***@example.com',
      expiresAt: new Date('2027-01-02T15:15:00Z'),
    });
  });

  it('keeps a keyed hash of the code, never the code', async () => {
    const { service, store } = setup();

    await service.request(1, NEW);

    const [row] = store.rows;
    expect(JSON.stringify(store.rows)).not.toContain(CODE);
    expect(row.codeHash).toBe(hashCode(CODE, 1, NEW));
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses the email the account already has, in any letter case', async () => {
    const { service, mailer } = setup();

    expect(await problem(service.request(1, 'Ana@Example.com'))).toMatchObject({
      statusCode: 400,
      fields: [{ field: 'email', message: EMAIL_CHANGE_MESSAGES.sameEmail }],
    });
    expect(mailer.sent).toHaveLength(0);
  });

  it("refuses another account's email as sign-up does", async () => {
    const { service, mailer, store } = setup();

    expect(await problem(service.request(1, 'BIA@example.com'))).toMatchObject({
      statusCode: 409,
      fields: [{ field: 'email', message: 'Este email já está em uso.' }],
    });
    expect(mailer.sent).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it('ends the earlier code when another is asked for', async () => {
    const { service } = setup();
    await service.request(1, NEW);

    await service.request(1, NEW);

    expect(await problem(service.confirm(1, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.wrong(4)),
    );
    await expect(service.confirm(1, '111111')).resolves.toEqual({ email: NEW });
  });

  it('never has two codes alive for one account, even asked together', async () => {
    const { service, store } = setup();

    await Promise.all([
      service.request(1, NEW),
      service.request(1, 'outra@example.com'),
    ]);

    const live = store.rows.filter((r) => !r.usedAt && !r.endedAt);
    expect(live).toHaveLength(1);
  });

  describe('when the email does not leave', () => {
    const notSent = {
      statusCode: 503,
      error: 'EMAIL_NOT_SENT',
      message: EMAIL_CHANGE_MESSAGES.notSent,
    };

    it('says so and keeps no code alive', async () => {
      const { service, mailer, store } = setup();
      mailer.failing = true;

      expect(await problem(service.request(1, NEW))).toEqual(notSent);

      expect(store.rows).toHaveLength(0);
      expect(store.sent).toHaveLength(0);
      await expect(service.pending(1)).resolves.toBeNull();
    });

    it('says so on a production server with no mail server', async () => {
      const { service, store } = setup(new NoMailer());

      expect(await problem(service.request(1, NEW))).toEqual(notSent);

      expect(store.rows).toHaveLength(0);
    });

    it('does not count against the student', async () => {
      const { service, mailer } = setup();
      mailer.failing = true;
      for (let i = 0; i < 12; i++) await problem(service.request(1, NEW));
      mailer.failing = false;

      await expect(service.request(1, NEW)).resolves.toBeTruthy();
    });

    it('leaves the earlier code, which did arrive, working', async () => {
      const { service, mailer } = setup();
      await service.request(1, NEW);
      mailer.failing = true;

      await problem(service.request(1, NEW));

      await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });
    });
  });

  describe('limits', () => {
    const { hourLimit, dayLimit, stillWorks } = EMAIL_CHANGE_MESSAGES;
    const tooMany = (message: string) => ({
      statusCode: 429,
      error: 'EMAIL_CODE_LIMIT',
      message,
    });

    it('sends a student 5 codes in an hour and no more', async () => {
      const { service, mailer, advance } = setup();
      for (let i = 0; i < 5; i++) await service.request(1, NEW);

      expect(await problem(service.request(1, NEW))).toEqual(
        tooMany(`${hourLimit} ${stillWorks}`),
      );
      expect(mailer.sent).toHaveLength(5);

      advance(16); // the last code is over
      expect(await problem(service.request(1, NEW))).toEqual(
        tooMany(hourLimit),
      );

      advance(45);
      await expect(service.request(1, NEW)).resolves.toBeTruthy();
    });

    it('sends a student 10 codes in a day and no more', async () => {
      const { service, mailer, advance } = setup();
      for (let i = 0; i < 10; i++) {
        await service.request(1, NEW);
        advance(61);
      }

      // Waiting an hour would not be enough, so it doesn't say that.
      expect(await problem(service.request(1, NEW))).toEqual(tooMany(dayLimit));
      expect(mailer.sent).toHaveLength(10);

      advance(24 * 60);
      await expect(service.request(1, NEW)).resolves.toBeTruthy();
    });

    it('leaves the code that arrived working when the limit is reached', async () => {
      const { service } = setup();
      for (let i = 0; i < 5; i++) await service.request(1, NEW);

      await problem(service.request(1, NEW));

      await expect(service.confirm(1, '444444')).resolves.toEqual({
        email: NEW,
      });
    });

    it('does not say that a code works when it is for another email', async () => {
      const { service } = setup();
      for (let i = 0; i < 5; i++) await service.request(1, NEW);

      expect(
        await problem(service.request(1, 'outro.email@example.com')),
      ).toEqual(tooMany(hourLimit));
    });

    // Sign-up checks no email: an account can be made with someone else's
    // address, asked for codes, deleted and made again.
    it('counts a mailbox across accounts that are deleted and made again', async () => {
      const { service, store, mailer } = setup();
      for (let i = 0; i < 5; i++) await service.request(1, NEW);
      store.rows = [];
      store.users.delete(1);
      store.users.set(9, {
        id: 9,
        email: 'Ana@example.com',
        tokenVersion: 0,
        kept: null,
      });

      expect(await problem(service.request(9, NEW))).toEqual(
        tooMany(hourLimit),
      );
      expect(mailer.sent).toHaveLength(5);
      expect(store.sent[0].addressHash).toBe(hashAddress('ana@example.com'));
      expect(JSON.stringify(store.sent)).not.toContain('ana@');
    });

    it('does not make one student wait for another', async () => {
      const { service } = setup();
      for (let i = 0; i < 5; i++) await service.request(1, NEW);

      await expect(
        service.request(2, 'bia.nova@example.com'),
      ).resolves.toBeTruthy();
    });
  });
});

describe('EmailChangeService.confirm', () => {
  it('changes the email with the code and tells both addresses', async () => {
    const { service, store, mailer } = setup();
    await service.request(1, NEW);

    await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });

    expect(store.users.get(1).email).toBe(NEW);
    await settle();
    const [, toOld, toNew] = mailer.sent;
    expect(toOld.to).toBe('ana@example.com');
    expect(toOld.text).toContain('O email da sua conta no CodeXLogi mudou.');
    expect(toOld.text).toContain(
      'Se não foi você que trocou, escreva para codextutor.app@gmail.com.',
    );
    expect(toNew.to).toBe(NEW);
    expect(toNew.text).toContain(
      'Este agora é o email da sua conta no CodeXLogi.',
    );
    expect(toNew.text).toContain('a***@example.com');
    expect(toNew.text).not.toContain('ana@example.com');
  });

  it('takes the support address from SUPPORT_EMAIL', async () => {
    const { service, mailer } = setup();
    await service.request(1, NEW);
    process.env.SUPPORT_EMAIL = 'ajuda@codex.example';
    try {
      await service.confirm(1, CODE);
    } finally {
      delete process.env.SUPPORT_EMAIL;
    }

    await settle();
    expect(mailer.sent[1].text).toContain('escreva para ajuda@codex.example.');
    expect(mailer.sent[2].text).toContain('escreva para ajuda@codex.example.');
  });

  it('ends the other sessions and keeps the one that typed the code', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);
    const token = { payload: { id: 1 }, sid: 'this-phone', ver: 0 };
    // The session check reads the account through Prisma.
    (service as any).prisma = {
      user: {
        findUnique: async () => ({
          tokenVersion: 0,
          keptSessionId: null,
          createdAt: new Date(0),
        }),
      },
    };

    await service.confirm(1, CODE, { ...token, iat: 1_800_000_000 });

    expect(store.users.get(1)).toMatchObject({
      tokenVersion: 1,
      kept: 'this-phone',
    });
  });

  it('ends a password reset link that went to the old address', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);

    await service.confirm(1, CODE);

    expect(store.resetLinks.has(1)).toBe(false);
  });

  it('works once', async () => {
    const { service } = setup();
    await service.request(1, NEW);
    await service.confirm(1, CODE);

    expect(await problem(service.confirm(1, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.noCode),
    );
  });

  it('sent twice together, changes the email once and tells once', async () => {
    const { service, store, mailer } = setup();
    await service.request(1, NEW);

    const answers = await Promise.allSettled([
      service.confirm(1, CODE),
      service.confirm(1, CODE),
    ]);

    expect(answers.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(store.users.get(1).tokenVersion).toBe(1);
    await settle();
    // The code, and one notice to each address.
    expect(mailer.sent).toHaveLength(3);
  });

  it('works for 15 minutes and not a moment longer', async () => {
    const { service, store, advance } = setup();
    await service.request(1, NEW);

    advance(15);

    expect(await problem(service.confirm(1, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.noCode),
    );
    expect(store.users.get(1).email).toBe('ana@example.com');
    // Too late is not a try.
    expect(store.rows[0].attempts).toBe(0);
  });

  it('still works one second before', async () => {
    const { service, advance } = setup();
    await service.request(1, NEW);

    advance(15 - 1 / 60);

    await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });
  });

  it('says how many tries are left after a wrong code', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);

    expect(await problem(service.confirm(1, WRONG))).toMatchObject(
      codeProblem('O código não confere. Você pode tentar mais 4 vezes.'),
    );
    await problem(service.confirm(1, WRONG));
    await problem(service.confirm(1, WRONG));
    expect(await problem(service.confirm(1, WRONG))).toMatchObject(
      codeProblem('O código não confere. Você pode tentar mais 1 vez.'),
    );
    expect(store.users.get(1).email).toBe('ana@example.com');
  });

  it('is dead after 5 wrong tries, even for the right code', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);
    for (let i = 0; i < 4; i++) await problem(service.confirm(1, WRONG));

    expect(await problem(service.confirm(1, WRONG))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.wrongLastTry),
    );
    expect(await problem(service.confirm(1, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.noTriesLeft),
    );
    expect(store.users.get(1).email).toBe('ana@example.com');
    expect(store.rows[0].attempts).toBe(5);
    await expect(service.pending(1)).resolves.toBeNull();
  });

  it('accepts the right code on the fifth try', async () => {
    const { service } = setup();
    await service.request(1, NEW);
    for (let i = 0; i < 4; i++) await problem(service.confirm(1, WRONG));

    await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });
  });

  it('counts tries sent together one by one: 5 of 20 are looked at', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);
    const guesses = Array.from({ length: 20 }, (_, i) =>
      String(100000 + i),
    ).concat(CODE);

    const answers = await Promise.all(
      guesses.map((guess) => problem(service.confirm(1, guess))),
    );

    expect(store.rows[0].attempts).toBe(5);
    const looked = answers.filter(({ fields }) =>
      fields[0].message.startsWith('O código não confere'),
    );
    expect(looked).toHaveLength(5);
    // The right code came after the fifth.
    expect(store.users.get(1).email).toBe('ana@example.com');
  });

  it('is tied to the new email that was asked for', async () => {
    const { service, store } = setup();
    await service.request(1, NEW);
    // The same digits for another address are another hash.
    store.rows[0].newEmail = 'ladrao@example.com';

    expect(await problem(service.confirm(1, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.wrong(4)),
    );
    expect(store.users.get(1).email).toBe('ana@example.com');
  });

  it("is tied to the account: another student's code does nothing", async () => {
    const { service, store } = setup();
    await service.request(1, NEW);

    expect(await problem(service.confirm(2, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.noCode),
    );
    await service.request(2, 'bia.nova@example.com');
    expect(await problem(service.confirm(2, CODE))).toMatchObject(
      codeProblem(EMAIL_CHANGE_MESSAGES.wrong(4)),
    );
    expect(store.users.get(2).email).toBe('bia@example.com');
  });

  it('answers as sign-up does when someone took the email meanwhile', async () => {
    const { service, store, mailer } = setup();
    await service.request(1, NEW);
    store.users.get(2).email = NEW;

    expect(await problem(service.confirm(1, CODE))).toMatchObject({
      statusCode: 409,
      fields: [{ field: 'email', message: 'Este email já está em uso.' }],
    });

    expect(store.users.get(1).email).toBe('ana@example.com');
    expect(mailer.sent).toHaveLength(1);
    // The code was for an address that can't be had any more.
    await expect(service.pending(1)).resolves.toBeNull();
  });

  it('changes the email even when the notices fail', async () => {
    const { service, store, mailer } = setup();
    await service.request(1, NEW);
    mailer.failing = true;

    await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });

    expect(store.users.get(1).email).toBe(NEW);
  });

  it('does not wait for the notices: a slow mail server is not a failure', async () => {
    const { service, store, mailer } = setup();
    await service.request(1, NEW);
    mailer.send = () => new Promise(() => undefined);

    await expect(service.confirm(1, CODE)).resolves.toEqual({ email: NEW });

    expect(store.users.get(1).email).toBe(NEW);
  });

  it('keeps the addresses out of the log when an email fails', async () => {
    const { service, mailer } = setup();
    const logged: unknown[] = [];
    jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((...args) => void logged.push(...args));
    await service.request(1, NEW);
    mailer.failing = true;

    await problem(service.request(1, NEW));
    await service.confirm(1, CODE);
    await settle();

    expect(logged).toHaveLength(3);
    expect(JSON.stringify(logged)).not.toContain('@');
  });

  it('answers 404 for an account that is gone', async () => {
    const { service } = setup();

    expect(await problem(service.confirm(77, CODE))).toMatchObject({
      statusCode: 404,
    });
  });
});

describe('EmailChangeService.pending', () => {
  it('is the request whose code still works', async () => {
    const { service, advance } = setup();
    await expect(service.pending(1)).resolves.toBeNull();
    await service.request(1, NEW);
    advance(14);

    await expect(service.pending(1)).resolves.toEqual({
      email: NEW,
      sentTo: 'a***@example.com',
      expiresAt: new Date('2027-01-02T15:15:00Z'),
    });

    advance(1);
    await expect(service.pending(1)).resolves.toBeNull();
  });

  it('is nothing after the email changed', async () => {
    const { service } = setup();
    await service.request(1, NEW);
    await service.confirm(1, CODE);

    await expect(service.pending(1)).resolves.toBeNull();
  });
});

describe('a session that is over', () => {
  const token = { payload: { id: 1 }, ver: 0, sid: 'old', iat: 1_800_000_000 };
  const ended = { response: { statusCode: 401, error: 'SESSION_ENDED' } };
  const over = () => {
    const made = setup();
    (made.service as any).prisma = {
      user: {
        findUnique: async () => ({
          tokenVersion: 1,
          keptSessionId: null,
          createdAt: new Date(0),
        }),
      },
    };
    return made;
  };

  it('can ask for no code', async () => {
    const { service, mailer } = over();

    await expect(service.request(1, NEW, token)).rejects.toMatchObject(ended);
    expect(mailer.sent).toHaveLength(0);
  });

  it('can use no code, and uses up no try', async () => {
    const { service, store } = over();
    await service.request(1, NEW);

    await expect(service.confirm(1, CODE, token)).rejects.toMatchObject(ended);
    await expect(service.pending(1, token)).rejects.toMatchObject(ended);

    expect(store.rows[0].attempts).toBe(0);
    expect(store.users.get(1).email).toBe('ana@example.com');
  });
});

describe('EmailChangeService.forgetOld', () => {
  it('deletes requests and counts a day after they were made', async () => {
    const { service, store, advance } = setup();
    await service.request(1, NEW);
    advance(23 * 60);
    await service.request(2, 'bia.nova@example.com');
    advance(61);

    await service.forgetOld();

    expect(store.rows.map((r) => r.userId)).toEqual([2]);
    expect(store.sent).toHaveLength(1);
  });
});
