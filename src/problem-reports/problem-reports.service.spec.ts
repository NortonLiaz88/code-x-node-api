import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DEFAULT_SUPPORT_EMAIL, supportEmail } from 'src/mail/support';
import { Mail, Mailer } from 'src/password-reset/mailer';
import {
  MAX_PROBLEM_TEXT,
  PROBLEM_KINDS,
  PROBLEM_SCREENS,
  ProblemReportDto,
  ResolveProblemReportDto,
} from './dto/problem-report.dto';
import {
  DAILY_PROBLEM_REPORTS,
  DAILY_REPORT_EMAILS,
  PAGE_SIZE,
  ProblemReportsService,
} from './problem-reports.service';
import {
  NewProblemReport,
  ProblemReportRow,
  ProblemReportStore,
  ReportedLesson,
} from './problem-reports.store';

const LESSON = '67184d947555eb9485db5713';
const NOON = new Date('2027-03-09T15:00:00Z'); // 12:00 in São Paulo

class MemoryStore implements ProblemReportStore {
  rows: ProblemReportRow[] = [];
  clock = NOON;

  async countSince(userId: number, since: Date) {
    return this.rows.filter(
      (row) => row.userId === userId && row.createdAt >= since,
    ).length;
  }
  async add(report: NewProblemReport) {
    const row = {
      ...report,
      id: this.rows.length + 1,
      createdAt: this.clock,
      resolvedAt: null,
    };
    this.rows.push(row);
    return row;
  }
  async page(skip: number, take: number) {
    const open = (row: ProblemReportRow) => Number(row.resolvedAt === null);
    const rows = [...this.rows].sort(
      (a, b) => open(b) - open(a) || b.id - a.id,
    );
    return { total: rows.length, rows: rows.slice(skip, skip + take) };
  }
  async resolve(id: number, resolvedAt: Date | null) {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return null;
    row.resolvedAt = resolvedAt;
    return row;
  }
}

class Outbox implements Mailer {
  sent: Mail[] = [];
  fail = false;
  async send(mail: Mail) {
    if (this.fail) throw new Error(`SMTP refused: ${mail.text}`);
    this.sent.push(mail);
  }
}

const lessons: Record<string, ReportedLesson> = {
  [LESSON]: { referenceId: LESSON, recordId: 'py-V2-1', recordVersion: 3 },
};

const make = (env: NodeJS.ProcessEnv = {}) => {
  const store = new MemoryStore();
  const outbox = new Outbox();
  const source = {
    lesson: jest.fn(async (id: string) => lessons[id] ?? null),
  };
  const service = new ProblemReportsService(
    store,
    source,
    outbox,
    () => store.clock,
    env,
  );
  return { store, outbox, source, service };
};

// The email is sent after the answer: let it go out.
const settle = () => new Promise((resolve) => setImmediate(resolve));

const errorsOf = async (body: object) =>
  (await validate(plainToInstance(ProblemReportDto, body))).map(
    (e) => e.property,
  );

const SECRET = 'Meu nome é Ana, ana@example.com';

describe('ProblemReportsService', () => {
  it("saves the report with the student's id and answers with its number", async () => {
    const { service, store } = make();

    const answer = await service.report(7, {
      kind: 'app_broken',
      screen: 'account',
      text: '  O app fechou.  ',
      appVersion: '1.0-beta',
      androidVersion: '14',
      deviceModel: 'samsung SM-A155M',
    });

    expect(answer).toEqual({ id: 1 });
    expect(store.rows).toEqual([
      {
        id: 1,
        userId: 7,
        kind: 'app_broken',
        text: 'O app fechou.',
        screen: 'account',
        lessonReferenceId: null,
        lessonRecordId: null,
        lessonVersion: null,
        appVersion: '1.0-beta',
        androidVersion: '14',
        deviceModel: 'samsung SM-A155M',
        createdAt: NOON,
        resolvedAt: null,
      },
    ]);
  });

  it('keeps the lesson as the lesson store names it, with the version the student saw', async () => {
    const { service, store } = make();

    await service.report(7, {
      kind: 'lesson_error',
      screen: 'lesson',
      lessonId: LESSON,
      lessonVersion: 2,
    });
    await service.report(7, {
      kind: 'lesson_error',
      screen: 'lesson_not_loaded',
      lessonId: LESSON,
    });

    expect(
      store.rows.map((row) => [row.lessonRecordId, row.lessonVersion]),
    ).toEqual([
      ['py-V2-1', 2],
      ['py-V2-1', 3],
    ]);
    expect(store.rows[0].lessonReferenceId).toBe(LESSON);
    expect(store.rows[0].text).toBeNull();
  });

  it('ignores a lesson that does not exist, version included, and saves the report', async () => {
    const { service, store } = make();

    await service.report(7, {
      kind: 'lesson_error',
      screen: 'lesson',
      lessonId: 'ffffffffffffffffffffffff',
      lessonVersion: 9,
    });

    expect(store.rows[0]).toMatchObject({
      lessonReferenceId: null,
      lessonRecordId: null,
      lessonVersion: null,
    });
  });

  it('saves the report when the lesson store is down', async () => {
    const { service, store, source } = make();
    source.lesson.mockRejectedValue(new Error('mongo is down'));

    await service.report(7, {
      kind: 'lesson_error',
      screen: 'lesson',
      lessonId: LESSON,
    });

    expect(store.rows).toHaveLength(1);
    expect(store.rows[0].lessonReferenceId).toBeNull();
  });

  describe('the day limit', () => {
    const send = (service: ProblemReportsService, userId = 7) =>
      service.report(userId, { kind: 'unclear', screen: 'account' });

    it('is 10 a day', () => expect(DAILY_PROBLEM_REPORTS).toBe(10));

    it('refuses the 11th of a day with words to show, and saves nothing', async () => {
      const { service, store } = make();
      for (let i = 0; i < DAILY_PROBLEM_REPORTS; i++) await send(service);

      const refused = await send(service).catch((err) => err);

      expect(refused.getStatus()).toBe(429);
      expect(refused.getResponse()).toEqual({
        statusCode: 429,
        error: 'PROBLEM_REPORT_DAILY_LIMIT',
        message:
          'Você já enviou 10 relatos hoje. Amanhã você pode enviar de novo.',
      });
      expect(store.rows).toHaveLength(DAILY_PROBLEM_REPORTS);
    });

    it('counts each student apart', async () => {
      const { service } = make();
      for (let i = 0; i < DAILY_PROBLEM_REPORTS; i++) await send(service);

      await expect(send(service, 8)).resolves.toEqual({ id: 11 });
    });

    it('starts again at midnight in São Paulo', async () => {
      const { service, store } = make();
      store.clock = new Date('2027-03-10T02:59:00Z'); // 23:59 on the 9th
      for (let i = 0; i < DAILY_PROBLEM_REPORTS; i++) await send(service);
      await expect(send(service)).rejects.toMatchObject({ status: 429 });

      store.clock = new Date('2027-03-10T03:00:00Z'); // 00:00 on the 10th
      await expect(send(service)).resolves.toEqual({ id: 11 });
    });
  });

  describe('the email', () => {
    const lessonReport: ProblemReportDto = {
      kind: 'lesson_error',
      screen: 'lesson',
      text: SECRET,
      lessonId: LESSON,
      lessonVersion: 2,
      appVersion: '1.0-beta',
      androidVersion: '14',
      deviceModel: 'samsung SM-A155M',
    };

    it('goes to SUPPORT_EMAIL with the number, kind, text, lesson and versions', async () => {
      const { service, outbox } = make({ SUPPORT_EMAIL: 'vitor@example.com' });

      await service.report(7, lessonReport);
      await settle();

      expect(outbox.sent).toHaveLength(1);
      const [mail] = outbox.sent;
      expect(mail.to).toBe('vitor@example.com');
      expect(mail.subject).toBe('CodeXLogi problem report #1: lesson_error');
      expect(mail.text.split('\n')).toEqual([
        'Problem report #1',
        'Sent: 2027-03-09T15:00:00.000Z',
        'Kind: A lesson has a mistake',
        'Screen: lesson',
        `Lesson: py-V2-1, version 2 (lesson id ${LESSON})`,
        'App version: 1.0-beta',
        'Android version: 14',
        'Phone: samsung SM-A155M',
        '',
        'What the student wrote:',
        SECRET,
        '',
        'To see whose it is, or to mark it as done: GET /admin/problem-reports.',
      ]);
    });

    it('goes to the default address when SUPPORT_EMAIL is not set', async () => {
      const { service, outbox } = make();

      await service.report(7, { kind: 'unclear', screen: 'account' });
      await settle();

      expect(outbox.sent[0].to).toBe('codextutor.app@gmail.com');
      expect(outbox.sent[0].text).toContain('The student wrote nothing.');
      expect(outbox.sent[0].text).toContain('Lesson: none');
    });

    it("is plain text, with the student's words in the body alone", async () => {
      const { service, outbox } = make();
      const text = 'x\nBcc: all@example.com\n<script>alert(1)</script>';

      await service.report(7, { kind: 'other', screen: 'account', text });
      await settle();

      const [mail] = outbox.sent;
      expect(Object.keys(mail).sort()).toEqual(['subject', 'text', 'to']);
      expect(mail.subject).toBe('CodeXLogi problem report #1: other');
      expect(mail.to).toBe(DEFAULT_SUPPORT_EMAIL);
      expect(mail.text).toContain(text);
    });

    it('never says who the student is', async () => {
      const { service, outbox } = make();

      await service.report(4242, { kind: 'unclear', screen: 'account' });
      await settle();

      expect(JSON.stringify(outbox.sent[0])).not.toContain('4242');
    });

    it('that fails loses nothing, and keeps the text out of the log', async () => {
      const { service, outbox, store } = make();
      outbox.fail = true;
      const logged: unknown[] = [];
      const error = jest
        .spyOn((service as any).logger, 'error')
        .mockImplementation((...args) => logged.push(...args));

      await expect(service.report(7, lessonReport)).resolves.toEqual({ id: 1 });
      await settle();

      expect(store.rows).toHaveLength(1);
      expect(error).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(logged)).toContain('#1');
      expect(JSON.stringify(logged)).not.toContain('Ana');
    });

    // Sign-up checks no email, so one person can have many accounts.
    it('goes 30 times in a day at most, and every report is saved', async () => {
      const { service, outbox, store } = make();
      const warned: unknown[] = [];
      jest
        .spyOn((service as any).logger, 'warn')
        .mockImplementation((...args) => warned.push(...args));

      for (let student = 1; student <= 5; student++) {
        for (let n = 0; n < 8; n++) {
          await service.report(student, { kind: 'unclear', screen: 'account' });
        }
        // Deleting the account deletes its reports, not the count.
        store.rows = store.rows.filter((row) => row.userId !== 1);
      }
      await settle();

      expect(DAILY_REPORT_EMAILS).toBe(30);
      expect(outbox.sent).toHaveLength(30);
      const last = 'This is the last email about reports today.';
      expect(outbox.sent[28].text).not.toContain(last);
      expect(outbox.sent[29].text).toContain(last);
      expect(store.rows).toHaveLength(32);
      expect(warned).toHaveLength(10);

      store.clock = new Date('2027-03-10T03:00:00Z'); // midnight in São Paulo
      await service.report(9, { kind: 'unclear', screen: 'account' });
      await settle();
      expect(outbox.sent).toHaveLength(31);
    });

    it('is not waited for: a slow mail server does not hold the answer', async () => {
      const { service, outbox } = make();
      outbox.send = () => new Promise(() => undefined);

      await expect(
        service.report(7, { kind: 'unclear', screen: 'account' }),
      ).resolves.toEqual({ id: 1 });
    });
  });

  describe('supportEmail', () => {
    it('reads one address from SUPPORT_EMAIL, or keeps the default', () => {
      expect(supportEmail({})).toBe('codextutor.app@gmail.com');
      expect(supportEmail({ SUPPORT_EMAIL: ' a@b.co ' })).toBe('a@b.co');
      for (const bad of [
        '',
        'nobody',
        'a@b.co, c@d.co',
        'a@b.co\nBcc: x@y.z',
      ]) {
        expect(supportEmail({ SUPPORT_EMAIL: bad })).toBe(
          DEFAULT_SUPPORT_EMAIL,
        );
      }
    });
  });

  describe('for an admin', () => {
    const fill = async (count: number) => {
      const made = make();
      for (let i = 0; i < count; i++) {
        await made.service.report(100 + i, {
          kind: 'unclear',
          screen: 'account',
        });
      }
      return made;
    };

    it('lists the open ones first, then the newest first, with the account', async () => {
      const { service } = await fill(4);
      await service.resolve(4, true);

      const { reports, ...page } = await service.list(1);

      expect(page).toEqual({ page: 1, pageSize: 20, total: 4, pages: 1 });
      expect(reports.map((r) => r.id)).toEqual([3, 2, 1, 4]);
      expect(reports[0].userId).toBe(102);
    });

    it('gives 20 a page', async () => {
      const { service } = await fill(PAGE_SIZE + 1);

      expect((await service.list(1)).reports).toHaveLength(PAGE_SIZE);
      const second = await service.list(2);
      expect(second.reports.map((r) => r.id)).toEqual([1]);
      expect(second.pages).toBe(2);
      // A page that is not a page is the first.
      expect((await service.list(0)).page).toBe(1);
      expect((await service.list(NaN)).page).toBe(1);
    });

    it('marks one as done with the time, opens it again, and 404s on an unknown one', async () => {
      const { service } = await fill(1);

      expect((await service.resolve(1, true)).resolvedAt).toEqual(NOON);
      expect((await service.resolve(1, false)).resolvedAt).toBeNull();
      await expect(service.resolve(2, true)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('ProblemReportDto', () => {
    const base = { kind: 'app_broken', screen: 'account' };

    it('has four kinds and accepts each with no text, but for "other"', async () => {
      expect(PROBLEM_KINDS).toEqual([
        'app_broken',
        'lesson_error',
        'unclear',
        'other',
      ]);
      for (const kind of ['app_broken', 'lesson_error', 'unclear']) {
        expect(await errorsOf({ ...base, kind })).toEqual([]);
        expect(await errorsOf({ ...base, kind, text: '   ' })).toEqual([]);
      }
      for (const text of [undefined, '', '   ', null]) {
        expect(await errorsOf({ ...base, kind: 'other', text })).toEqual([
          'text',
        ]);
      }
      expect(await errorsOf({ ...base, kind: 'other', text: 'x' })).toEqual([]);
    });

    it('accepts every screen of the list and no other', async () => {
      for (const screen of PROBLEM_SCREENS) {
        expect(await errorsOf({ ...base, screen })).toEqual([]);
      }
      expect(await errorsOf({ ...base, screen: 'chat' })).toEqual(['screen']);
      expect(await errorsOf({ kind: 'unclear' })).toEqual(['screen']);
    });

    it('refuses an unknown kind and a text of 1001 characters', async () => {
      expect(MAX_PROBLEM_TEXT).toBe(1000);
      expect(await errorsOf({ ...base, kind: 'spam' })).toEqual(['kind']);
      expect(await errorsOf({ screen: 'account' })).toEqual(['kind']);
      expect(await errorsOf({ ...base, text: 'x'.repeat(1000) })).toEqual([]);
      expect(await errorsOf({ ...base, text: 'x'.repeat(1001) })).toEqual([
        'text',
      ]);
      expect(await errorsOf({ ...base, text: 5 })).toEqual(['text']);
    });

    it('refuses a lesson id or a version that is not one', async () => {
      expect(
        await errorsOf({ ...base, lessonId: LESSON, lessonVersion: 2 }),
      ).toEqual([]);
      expect(
        await errorsOf({ ...base, lessonId: 'py-V2-1', lessonVersion: 1.5 }),
      ).toEqual(['lessonId', 'lessonVersion']);
      expect(await errorsOf({ ...base, lessonVersion: 0 })).toEqual([
        'lessonVersion',
      ]);
      expect(await errorsOf({ ...base, lessonId: { $ne: '' } })).toEqual([
        'lessonId',
      ]);
    });

    it('takes versions and a phone model of one short line', async () => {
      expect(
        await errorsOf({
          ...base,
          appVersion: '1.0-beta',
          androidVersion: '14',
          deviceModel: 'motorola moto g(60)',
        }),
      ).toEqual([]);
      expect(
        await errorsOf({
          ...base,
          appVersion: '1.0\nBcc: x@example.com',
          androidVersion: 'x'.repeat(33),
          deviceModel: '<b>',
        }),
      ).toEqual(['appVersion', 'androidVersion', 'deviceModel']);
    });

    it('has nothing for a name, an email, a screenshot or an answer', () => {
      const known = Object.keys(
        plainToInstance(ProblemReportDto, {
          kind: 'other',
          text: 'x',
          screen: 'lesson',
          lessonId: LESSON,
          lessonVersion: 1,
          appVersion: '1',
          androidVersion: '1',
          deviceModel: 'x',
        }),
      ).sort();
      expect(known).toEqual([
        'androidVersion',
        'appVersion',
        'deviceModel',
        'kind',
        'lessonId',
        'lessonVersion',
        'screen',
        'text',
      ]);
    });
  });

  describe('ResolveProblemReportDto', () => {
    it('takes true or false, and nothing else', async () => {
      const errors = async (body: object) =>
        (await validate(plainToInstance(ResolveProblemReportDto, body))).length;

      expect(await errors({ resolved: true })).toBe(0);
      expect(await errors({ resolved: false })).toBe(0);
      expect(await errors({ resolved: 'yes' })).toBe(1);
      expect(await errors({})).toBe(1);
    });
  });
});
