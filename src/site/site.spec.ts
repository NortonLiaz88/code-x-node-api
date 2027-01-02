import { INestApplication, RequestMethod, Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createHash } from 'crypto';
import * as request from 'supertest';
import { runInNewContext } from 'vm';
import { AppModule } from 'src/app.module';
import { AuthGuard, IS_PUBLIC_KEY } from 'src/main/usecases/auth/auth.guard';
import { waitlistPage } from 'src/waitlist/waitlist-page';
import { API_ADDRESS, API_SCRIPT, GUIDE_SLUGS, guidePage } from './guide-pages';
import { homePage } from './home-page';
import { publicRoutes } from './public-routes';
import { SiteController } from './site.controller';
import { STATUS_SCRIPT, statusPage } from './status-page';

const documented = publicRoutes().flatMap(({ routes }) => routes);

type Handler = {
  route: string;
  isPublic: boolean;
  limit?: number;
  status: number;
  body?: Type;
};

/** Every route of the API but the site's, read from the controllers. */
const routesOfTheApi = (): Handler[] => {
  const seen = new Set<unknown>();
  const controllers = new Set<Type>();
  const visit = (item: any) => {
    const module = item?.module ?? item;
    if (!module || seen.has(module)) return;
    seen.add(module);
    const of = (key: string) => [
      ...(Reflect.getMetadata?.(key, module) ?? []),
      ...(item[key] ?? []),
    ];
    of('controllers').forEach((controller) => controllers.add(controller));
    of('imports').forEach(visit);
  };
  visit(AppModule);
  // The site itself is in the API, and isn't a route to call.
  expect(controllers.delete(SiteController)).toBe(true);
  return [...controllers].flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller);
    return Object.getOwnPropertyNames(controller.prototype)
      .map((name) => controller.prototype[name])
      .filter((handler) => Reflect.hasMetadata('method', handler))
      .map((handler) => {
        const parts = [base, Reflect.getMetadata('path', handler)];
        const path = parts.join('/').split('/').filter(Boolean).join('/');
        const method = RequestMethod[Reflect.getMetadata('method', handler)];
        return {
          route: `${method} /${path}`,
          isPublic: !!(
            Reflect.getMetadata(IS_PUBLIC_KEY, handler) ??
            Reflect.getMetadata(IS_PUBLIC_KEY, controller)
          ),
          limit:
            Reflect.getMetadata('THROTTLER:LIMITdefault', handler) ??
            Reflect.getMetadata('THROTTLER:LIMITdefault', controller),
          status:
            Reflect.getMetadata('__httpCode__', handler) ??
            (method === 'POST' ? 201 : 200),
          body: (
            Reflect.getMetadata(
              'design:paramtypes',
              controller.prototype,
              handler.name,
            ) ?? []
          ).find((type: Type) => /Dto$/.test(type?.name)),
        };
      });
  });
};

describe('the page with the routes of the API', () => {
  const real = routesOfTheApi();

  it('has every public route, and no other', () => {
    const open = real.filter(({ isPublic }) => isPublic);

    expect(real.length).toBeGreaterThan(open.length);
    expect(documented.map((r) => `${r.method} ${r.path}`).sort()).toEqual(
      open.map(({ route }) => route).sort(),
    );
  });

  it('says the limit that each route has', () => {
    for (const { method, path, limit } of documented) {
      const found = real.find(({ route }) => route === `${method} ${path}`);
      expect([path, limit]).toEqual([path, found.limit]);
    }
  });

  it('shows the status of each answer, and a request the API takes', async () => {
    for (const { method, path, status, request: body } of documented) {
      const found = real.find(({ route }) => route === `${method} ${path}`);
      expect([path, status ?? 200]).toEqual([path, found.status]);
      expect([path, !!body]).toEqual([path, !!found.body]);
      if (body) {
        const errors = await validate(plainToInstance(found.body, body) as any);
        expect([path, errors]).toEqual([path, []]);
      }
    }
  });

  it('writes each request as a command, with its body', () => {
    const text = guidePage('api')
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<');
    for (const { method, path, request: body } of documented) {
      expect(text).toContain(
        body
          ? `curl -X ${method} ${API_ADDRESS}${path} `
          : `${method === 'POST' ? '-X POST ' : ''}${API_ADDRESS}${path}</code>`,
      );
      if (body) expect(text).toContain(`-d '${JSON.stringify(body, null, 2)}'`);
    }
  });

  it('has a button for each route it can call, and a place for the answer', () => {
    const html = guidePage('api');
    const buttons = [
      ...html.matchAll(/data-try="([^"]+)" aria-controls="([^"]+)"/g),
    ];

    expect(buttons.map(([, path]) => path)).toEqual(
      documented.filter(({ canTry }) => canTry).map(({ path }) => path),
    );
    for (const [, , id] of buttons) expect(html).toContain(`<pre id="${id}"`);
    for (const [, id] of html.matchAll(/data-copy="([^"]+)"/g)) {
      expect(html).toContain(`<code id="${id}">`);
    }
  });

  it('only calls routes that read', () => {
    const tried = documented.filter(({ canTry }) => canTry);

    expect(tried.length).toBeGreaterThan(0);
    for (const { method } of tried) expect(method).toBe('GET');
  });
});

describe('the site, asked for without a login', () => {
  let app: INestApplication;
  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [SiteController],
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  const pages = [
    '/',
    '/guide',
    '/status',
    ...GUIDE_SLUGS.map((slug) => `/guide/${slug}`),
  ];

  it.each(pages)('opens %s, which runs its own script only', async (path) => {
    const { text, headers } = await get(path).expect(200);
    const policy = headers['content-security-policy'];
    const script = /<script>([\s\S]*)<\/script>/.exec(text)?.[1];

    expect(headers['content-type']).toContain('text/html');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("img-src 'self'");
    expect(text.match(/<h1>/g)).toHaveLength(1);
    expect(text).not.toContain('undefined');
    expect(text).not.toMatch(/src="https?:/);
    if (script) {
      const hash = createHash('sha256').update(script).digest('base64');
      expect(policy).toContain(`script-src 'sha256-${hash}';`);
      expect(policy).toContain("connect-src 'self'");
    } else {
      expect(policy).not.toContain('script-src');
    }
  });

  it('has no link that leads nowhere', async () => {
    const html = [
      homePage(),
      statusPage(),
      ...GUIDE_SLUGS.map((slug) => guidePage(slug)),
    ].join('');
    const links = new Set(
      [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map(([, path]) => path),
    );
    const api = documented.map(({ path }) => path);

    expect(links.size).toBeGreaterThan(10);
    for (const path of links) {
      if (!api.includes(path)) await get(path).expect(200);
    }
  });

  it('gives its own files and nothing else of the disk', async () => {
    const image = await get('/site/lesson-path.webp').expect(200);
    expect(image.headers['content-type']).toBe('image/webp');

    expect(image.headers['cache-control']).toContain('max-age');

    const missing = await get('/site/other.webp').expect(404);
    expect(missing.headers['cache-control']).toBeUndefined();
    await get('/site/..%2Fsite.controller.js').expect(404);
  });

  it('says in words that a page of the guide does not exist', async () => {
    const { text } = await get('/guide/nothing').expect(404);
    expect(text).toContain('Esta página não existe');
    expect(text).toContain('href="/guide"');
  });

  it('marks the open page in the menu', () => {
    const marked = guidePage('tutor').match(/<a [^>]*aria-current[^>]*>/g);
    expect(marked).toEqual([
      '<a href="/guide" aria-current="page">',
      '<a href="/guide/tutor" aria-current="page">',
    ]);
  });

  it('can be reached from the pages with forms', () => {
    expect(waitlistPage()).toContain('<a href="/">');
  });
});

type Answer = { status: number; body: object } | Error;

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

const element = (attributes: Record<string, string> = {}) => {
  const listeners: Record<string, () => void> = {};
  return {
    value: '',
    textContent: '',
    className: '',
    hidden: true,
    setAttribute: (name: string, value: string) => {
      attributes[name] = value;
    },
    getAttribute: (name: string) => attributes[name],
    addEventListener: (event: string, listener: () => void) => {
      listeners[event] = listener;
    },
    fire: (event: string) => listeners[event](),
  };
};

const fetchOf = (answers: Answer[]) =>
  jest.fn(async (_path: string, _init?: object) => {
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return { status: answer.status, json: async () => answer.body };
  });

describe('the script of the status page', () => {
  const open = async (...answers: Answer[]) => {
    const byId: Record<string, ReturnType<typeof element>> = {};
    const fetch = fetchOf(answers);
    runInNewContext(STATUS_SCRIPT, {
      document: {
        getElementById: (id: string) => (byId[id] ??= element()),
      },
      fetch,
    });
    await flush();
    return { byId, fetch };
  };
  const report = (status: string, postgres: string, tutor: string) => ({
    status: status === 'down' ? 503 : 200,
    body: { status, checks: { postgres, mongo: 'up', tutor } },
  });

  it.each([
    ['ok', 'up', 'up', 'Tudo no ar', 'No ar', 'No ar'],
    ['degraded', 'up', 'down', 'O tutor está fora', 'No ar', 'Fora do ar'],
    ['down', 'down', 'up', 'O serviço está com', 'Fora do ar', 'No ar'],
  ])('says %s', async (status, db, tutor, title, dbWord, tutorWord) => {
    const { byId, fetch } = await open(report(status, db, tutor));

    expect(fetch.mock.calls).toEqual([['/health', { cache: 'no-store' }]]);
    expect(byId.state.className).toBe(`state ${status}`);
    expect(byId.mongo.textContent).toBe('No ar');
    expect(byId.title.textContent).toContain(title);
    expect(byId.postgres.textContent).toBe(dbWord);
    expect(byId.tutor.textContent).toBe(tutorWord);
  });

  it.each([
    ['no answer', new Error('offline')],
    ['an answer that is not a report', { status: 429, body: {} }],
  ])('says it could not ask with %s, and asks again', async (_, answer) => {
    const { byId, fetch } = await open(answer, report('ok', 'up', 'up'));
    expect(byId.title.textContent).toContain('Não conseguimos falar');
    expect(byId.tutor.textContent).toBe('Sem resposta');
    expect(byId.again.hidden).toBe(false);

    byId.again.fire('click');
    byId.again.fire('click');
    expect(fetch).toHaveBeenCalledTimes(2);
    await flush();
    expect(byId.title.textContent).toBe('Tudo no ar');
  });
});

describe('the script of the page with the routes', () => {
  let clipboard: { writeText: (text: string) => Promise<void> } | undefined;

  const open = (...answers: Answer[]) => {
    const byId: Record<string, ReturnType<typeof element>> = {};
    const routes = ['/health tutor', '/waitlist Lista'].map((text) => ({
      textContent: text,
      hidden: false,
    }));
    const button = element({
      'data-try': '/health',
      'aria-controls': 'answer',
    });
    const copy = element({ 'data-copy': 'command' });
    const section = { hidden: false, querySelector: () => null };
    const fetch = fetchOf(answers);
    runInNewContext(API_SCRIPT, {
      navigator: { clipboard },
      document: {
        getElementById: (id: string) => (byId[id] ??= element()),
        querySelectorAll: (selector: string) =>
          ({
            details: routes,
            section: [section],
            'button[data-try]': [button],
            'button[data-copy]': [copy],
          })[selector],
      },
      fetch,
    });
    return { byId, routes, button, copy, section, fetch };
  };

  it.each([
    ['says so', { writeText: jest.fn(async () => undefined) }, 'Copiado'],
    [
      'says when it is refused',
      {
        writeText: async () => {
          throw new Error();
        },
      },
      'Não deu para copiar',
    ],
    ['says when there is no clipboard', undefined, 'Não deu para copiar'],
  ])('copies a request, and %s', async (_, board, said) => {
    clipboard = board;
    const { byId, copy } = open();
    byId.command = element();
    byId.command.textContent = 'curl x';
    expect(copy.hidden).toBe(false);

    copy.fire('click');
    await flush();
    expect(copy.textContent).toBe(said);
    if (said === 'Copiado') {
      expect(board.writeText).toHaveBeenCalledWith('curl x');
    }
  });

  it('finds a route by any word it shows', () => {
    const { byId, routes, section } = open();
    expect(byId.search.hidden).toBe(false);
    // The stand-in section has no route left to show.
    expect(section.hidden).toBe(true);
    expect(byId.count.textContent).toBe('2 rotas.');

    byId.find.value = ' LISTA ';
    byId.find.fire('input');
    expect(routes.map(({ hidden }) => hidden)).toEqual([true, false]);
    expect(byId.count.textContent).toBe('1 rota.');
  });

  it('shows what the API answers, also when it fails', async () => {
    const { byId, button, fetch } = open(
      { status: 503, body: { status: 'down' } },
      new Error('offline'),
    );

    expect(button.hidden).toBe(false);
    button.fire('click');
    button.fire('click');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await flush();
    expect(fetch.mock.calls).toEqual([['/health', { cache: 'no-store' }]]);
    expect(byId.answer.hidden).toBe(false);
    expect(byId.answer.textContent).toContain('Resposta 503');
    expect(byId.answer.textContent).toContain('"down"');

    button.fire('click');
    await flush();
    expect(byId.answer.textContent).toContain('A API não respondeu.');
    expect(button.getAttribute('aria-disabled')).toBe('false');
  });
});
