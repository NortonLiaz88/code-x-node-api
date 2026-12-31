import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash } from 'crypto';
import * as request from 'supertest';
import { runInNewContext } from 'vm';
import { AuthGuard } from 'src/main/usecases/auth/auth.guard';
import {
  DELETE_ACCOUNT_SCRIPT,
  deleteAccountPage,
  privacyPage,
} from './privacy-pages';
import { PrivacyPagesController } from './privacy-pages.controller';
import { PRIVACY_POLICY_SECTIONS } from './privacy-policy';

const textOf = (html: string) =>
  html
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

describe('the public privacy pages', () => {
  it('shows the same policy as the app, every section of it', () => {
    const page = textOf(privacyPage());

    expect(PRIVACY_POLICY_SECTIONS.length).toBeGreaterThan(3);
    for (const { title, text } of PRIVACY_POLICY_SECTIONS) {
      expect(page).toContain(title);
      expect(page).toContain(text);
    }
    expect(page).toContain('href="/delete-account"');
  });

  it('says what is deleted and that it cannot be undone, and asks first', () => {
    const page = deleteAccountPage();

    expect(page).toContain('Não dá para desfazer.');
    expect(page).toContain('id="sure" name="sure" type="checkbox" required');
  });

  it('asks for nothing from another site', () => {
    expect(privacyPage() + deleteAccountPage()).not.toMatch(/https?:\/\//);
  });
});

describe('the public pages, asked for without a login', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [PrivacyPagesController],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it.each(['/privacy', '/delete-account'])('opens %s', async (path) => {
    const response = await request(app.getHttpServer()).get(path).expect(200);
    const policy = response.headers['content-security-policy'];

    expect(response.headers['content-type']).toContain('text/html');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
  });

  it('lets the page run its own script, and no other', async () => {
    const { text, headers } = await request(app.getHttpServer()).get(
      '/delete-account',
    );
    const [, script] = /<script>([\s\S]*)<\/script>/.exec(text);
    const hash = createHash('sha256').update(script).digest('base64');

    expect(headers['content-security-policy']).toContain(
      `script-src 'sha256-${hash}';`,
    );
  });

  it('keeps the password out of the address when the script is off', () => {
    expect(deleteAccountPage()).toContain('<form id="delete" method="post"');
    expect(deleteAccountPage()).toContain('<noscript>');
  });
});

/** Runs the page's script with the few parts of a browser that it uses. */
const openPage = (answers: { status: number; body?: unknown }[]) => {
  const element = () => ({
    value: '',
    checked: false,
    hidden: false,
    disabled: false,
    className: '',
    textContent: '',
    focus: jest.fn(),
  });
  let submit: (event: unknown) => void;
  const button = element();
  const byId: Record<string, any> = {
    email: element(),
    password: element(),
    sure: element(),
    status: element(),
    delete: {
      ...element(),
      reset: jest.fn(),
      querySelector: () => button,
      addEventListener: (_: string, listener: typeof submit) => {
        submit = listener;
      },
    },
  };
  const fetch = jest.fn(async (_path: string, _init: Record<string, any>) => {
    const { status, body } = answers.shift();
    return { status, ok: status < 300, json: async () => body };
  });
  runInNewContext(DELETE_ACCOUNT_SCRIPT, {
    document: { getElementById: (id: string) => byId[id] },
    fetch,
  });
  const press = async () => {
    const preventDefault = jest.fn();
    submit({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  return { byId, button, fetch, press };
};

describe('the script that deletes an account', () => {
  const filled = (answers: { status: number; body?: unknown }[]) => {
    const page = openPage(answers);
    page.byId.email.value = ' ana@example.com ';
    page.byId.password.value = 'segredo';
    page.byId.sure.checked = true;
    return page;
  };

  it('signs in and deletes with the token of that login', async () => {
    const { byId, fetch, press } = filled([
      { status: 200, body: { session: 'no', token: 'the-token' } },
      { status: 204 },
    ]);

    await press();

    const [login, remove] = fetch.mock.calls;
    expect(login[0]).toBe('/auth/login');
    expect(login[1].method).toBe('POST');
    expect(JSON.parse(login[1].body)).toEqual({
      email: 'ana@example.com',
      password: 'segredo',
    });
    expect(remove[0]).toBe('/me');
    expect(remove[1]).toMatchObject({
      method: 'DELETE',
      headers: { Authorization: 'Bearer the-token' },
    });
    expect(byId.status).toMatchObject({
      className: 'done',
      textContent: 'Sua conta e seus dados foram apagados.',
    });
    expect(byId.delete.hidden).toBe(true);
    expect(byId.delete.reset).toHaveBeenCalled();
  });

  it.each([
    ['sure', 'checked', false, 'Marque a caixa'],
    ['email', 'value', ' ', 'Escreva o email'],
    ['password', 'value', '', 'Escreva o email e a senha'],
  ])('sends nothing without %s', async (id, key, value, said) => {
    const { byId, fetch, press } = filled([]);
    byId[id][key] = value;

    await press();

    expect(fetch).not.toHaveBeenCalled();
    expect(byId.status.className).toBe('failed');
    expect(byId.status.textContent).toContain(said);
  });

  it.each([
    [401, 'Nada foi apagado.'],
    [429, 'Espere um minuto'],
    [500, 'Não deu para apagar agora.'],
  ])('deletes nothing when the login answers %i', async (status, said) => {
    const { byId, button, fetch, press } = filled([{ status }]);

    await press();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(byId.status.className).toBe('failed');
    expect(byId.status.textContent).toContain(said);
    expect(byId.delete.hidden).toBe(false);
    expect(button.disabled).toBe(false);
  });

  it("doesn't say it is deleted when the deletion fails", async () => {
    const { byId, press } = filled([
      { status: 200, body: { token: 'the-token' } },
      { status: 500 },
    ]);

    await press();

    expect(byId.status.className).toBe('failed');
    expect(byId.delete.hidden).toBe(false);
  });
});
