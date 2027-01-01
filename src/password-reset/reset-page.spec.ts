import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash } from 'crypto';
import * as request from 'supertest';
import { runInNewContext } from 'vm';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import { RESET_PAGE_SCRIPT } from './reset-page';
import { ResetPageController } from './reset-page.controller';

describe('GET /reset-password, asked for without a login', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [ResetPageController],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it('opens, and runs its own script and no other', async () => {
    const { text, headers } = await request(app.getHttpServer())
      .get('/reset-password')
      .expect(200);
    const [, script] = /<script>([\s\S]*)<\/script>/.exec(text);
    const hash = createHash('sha256').update(script).digest('base64');

    expect(headers['content-type']).toContain('text/html');
    expect(headers['content-security-policy']).toContain(
      `script-src 'sha256-${hash}';`,
    );
    expect(text).toContain('<noscript>');
    expect(text).not.toMatch(/https?:\/\//);
  });
});

/** Runs the page's script with the few parts of a browser that it uses. */
const openPage = (hash: string) => {
  const byId = {
    ready: { hidden: true },
    broken: { hidden: true },
    open: {
      href: undefined as string | undefined,
      removeAttribute() {
        this.href = undefined;
      },
    },
  };
  const location = { hash };
  let changed: () => void;
  runInNewContext(RESET_PAGE_SCRIPT, {
    document: { getElementById: (id: keyof typeof byId) => byId[id] },
    location,
    window: {
      addEventListener: (event: string, listener: () => void) => {
        if (event === 'hashchange') changed = listener;
      },
    },
  });
  const goTo = (next: string) => {
    location.hash = next;
    changed();
  };
  return { byId, goTo };
};

describe('the script that opens the app', () => {
  it('gives the app the token of the link', () => {
    const { byId } = openPage('#token=aB3_-z');

    expect(byId.open.href).toBe('codex://reset-password?token=aB3_-z');
    expect(byId.ready.hidden).toBe(false);
    expect(byId.broken.hidden).toBe(true);
  });

  it.each(['', '#token=', '#token=a&b=c', '#token=%22', '#other=abc'])(
    'says the link is incomplete for "%s"',
    (hash) => {
      const { byId } = openPage(hash);

      expect(byId.open.href).toBeUndefined();
      expect(byId.ready.hidden).toBe(true);
      expect(byId.broken.hidden).toBe(false);
    },
  );

  it('follows a second link opened in the same tab', () => {
    const { byId, goTo } = openPage('#token=first');

    goTo('#token=second');
    expect(byId.open.href).toBe('codex://reset-password?token=second');

    goTo('');
    expect(byId.open.href).toBeUndefined();
    expect(byId.ready.hidden).toBe(true);
  });
});
