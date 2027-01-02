import { DEFAULT_RATE_LIMIT } from 'src/infra/http/security/rate-limits';
import { escapeHtml } from 'src/web/page';
import { GUIDE, GuidePage } from './guide';
import { PublicRoute, publicRoutes } from './public-routes';
import { sitePage } from './site-page';

/** Where production answers (README, "Deploy"). */
export const API_ADDRESS = 'https://api-codex.coffelabs.com.br';

/** Searches the routes, copies an example and calls a route that reads. */
export const API_SCRIPT = `  (function () {
    var find = document.getElementById('find');
    var count = document.getElementById('count');
    var routes = [].slice.call(document.querySelectorAll('details'));
    function search() {
      var words = find.value.trim().toLowerCase();
      var found = routes.filter(function (route) {
        route.hidden = route.textContent.toLowerCase().indexOf(words) < 0;
        return !route.hidden;
      }).length;
      [].forEach.call(document.querySelectorAll('section'), function (section) {
        section.hidden = !section.querySelector('details:not([hidden])');
      });
      count.textContent = found === 0 ? 'Nenhuma rota com esse texto.' : found === 1 ? '1 rota.' : found + ' rotas.';
    }
    find.addEventListener('input', search);
    document.getElementById('search').hidden = false;
    search();

    [].forEach.call(document.querySelectorAll('button[data-copy]'), function (button) {
      button.hidden = false;
      button.addEventListener('click', function () {
        var text = document.getElementById(button.getAttribute('data-copy')).textContent;
        Promise.resolve().then(function () { return navigator.clipboard.writeText(text); })
          .then(function () { button.textContent = 'Copiado'; })
          .catch(function () { button.textContent = 'Não deu para copiar'; });
      });
    });

    [].forEach.call(document.querySelectorAll('button[data-try]'), function (button) {
      var answer = document.getElementById(button.getAttribute('aria-controls'));
      // Not "disabled", which would take the keyboard's focus away.
      var busy = false;
      function setBusy(value) {
        busy = value;
        button.setAttribute('aria-disabled', String(value));
      }
      button.hidden = false;
      button.addEventListener('click', function () {
        if (busy) return;
        setBusy(true);
        fetch(button.getAttribute('data-try'), { cache: 'no-store' })
          .then(function (response) {
            return response.json().then(function (body) {
              answer.textContent = 'Resposta ' + response.status + '\\n' + JSON.stringify(body, null, 2);
            });
          })
          .catch(function () { answer.textContent = 'A API não respondeu. Tente de novo em alguns minutos.'; })
          .then(function () { answer.hidden = false; setBusy(false); });
      });
    });
  })();`;

const json = (value: object) => JSON.stringify(value, null, 2);

const curl = ({ method, path, request }: PublicRoute) =>
  request
    ? `curl -X ${method} ${API_ADDRESS}${path} \\
  -H 'Content-Type: application/json' \\
  -d '${json(request)}'`
    : `curl ${method === 'POST' ? '-X POST ' : ''}${
        path === '/app' ? '-o codexlogi.apk ' : ''
      }${API_ADDRESS}${path}`;

const answerOf = ({ answer, answerText, isPage }: PublicRoute) => {
  if (answer) {
    return `<pre tabindex="0"><code>${escapeHtml(json(answer))}</code></pre>`;
  }
  return `<p>${isPage ? 'Uma página em HTML.' : answerText}</p>`;
};

const routeHtml = (route: PublicRoute) => {
  const { method, path, summary, limit, limitFor, note, errors } = route;
  const id = `${method}${path}`.toLowerCase().replace(/[^a-z]+/g, '-');
  return `<details>
<summary><strong class="verb ${method}">${method}</strong> <code>${path}</code><span class="what">${summary}</span></summary>
<div class="inside">
${note ? `<p>${note}</p>` : ''}
${
  limit
    ? `<p>Limite: ${limit} pedidos por minuto${
        limitFor ? ` ${limitFor}` : ''
      }.</p>`
    : ''
}
<h3>Pedido</h3>
<pre tabindex="0"><code id="${id}">${escapeHtml(curl(route))}</code></pre>
<p class="row"><button type="button" data-copy="${id}" hidden>Copiar o pedido</button>${
    route.canTry
      ? `<button type="button" data-try="${path}" aria-controls="${id}-answer" hidden>Testar agora</button>`
      : ''
  }${
    route.isPage ? `<a class="button" href="${path}">Abrir a página</a>` : ''
  }</p>
${
  route.canTry
    ? `<pre id="${id}-answer" role="status" tabindex="0" hidden></pre>`
    : ''
}
<h3>Exemplo de resposta (${route.status ?? 200})</h3>
${answerOf(route)}
${
  errors
    ? `<h3>Erros</h3><ul>${errors
        .map(([status, when]) => `<li><code>${status}</code> ${when}</li>`)
        .join('')}</ul>`
    : ''
}
</div></details>`;
};

const API_PAGE: GuidePage = {
  slug: 'api',
  title: 'Rotas públicas da API',
  body: () => `<p>Estas são as rotas que respondem sem login. O endereço é <code>${API_ADDRESS}</code>. As respostas são em JSON, menos onde está escrito. As outras rotas precisam de uma conta e são usadas pelo app.</p>
<div id="search" hidden><label for="find">Procurar uma rota</label><input id="find" type="search" autocomplete="off"><p id="count" role="status"></p></div>
${publicRoutes()
  .map(
    ({ title, routes }) =>
      `<section><h2>${title}</h2>\n${routes
        .map(routeHtml)
        .join('\n')}</section>`,
  )
  .join('\n')}
<h2>Limites</h2>
<p>Cada endereço de internet pode fazer ${
    DEFAULT_RATE_LIMIT.limit
  } pedidos por minuto, menos em <code>/health</code>, que não tem limite. Algumas rotas têm um limite menor, escrito em cada uma. Acima do limite, a resposta é <code>429</code> com uma mensagem pronta para mostrar.</p>
<h2>Erros nos campos</h2>
<p>Nas respostas <code>400</code> e <code>409</code> por causa de um campo, a lista <code>fields</code> diz qual é o campo e por quê.</p>
<pre tabindex="0"><code>${escapeHtml(
    json({
      statusCode: 409,
      error: 'Conflict',
      message: '…',
      fields: [{ field: 'email', message: 'Este email já está em uso.' }],
    }),
  )}</code></pre>`,
};

const MENU = GUIDE.map(({ title, pages }, index) => ({
  title,
  pages: index === GUIDE.length - 1 ? [...pages, API_PAGE] : pages,
}));
const PAGES = MENU.flatMap(({ pages }) => pages);

export const GUIDE_SLUGS = PAGES.map(({ slug }) => slug);

/** A page of the guide with its menu, or null when there is none. */
export const guidePage = (slug: string): string | null => {
  const index = GUIDE_SLUGS.indexOf(slug);
  if (index < 0) return null;
  const page = PAGES[index];
  const next = PAGES[index + 1];
  const isApi = page === API_PAGE;
  return sitePage(
    {
      title: `CodeXLogi: ${page.title}`,
      current: isApi ? '/guide/api' : '/guide',
    },
    `<div class="wrap page guide">
<article>
<h1>${page.title}</h1>
${page.body()}
${
  next
    ? `<p><a class="button" href="/guide/${next.slug}">Próxima página: ${next.title}</a></p>`
    : ''
}
</article>
<nav class="menu" aria-label="Documentação">${MENU.map(
      ({ title, pages }) =>
        `<strong>${title}</strong>${pages
          .map(
            (item) =>
              `<a href="/guide/${item.slug}"${
                item === page ? ' aria-current="page"' : ''
              }>${item.title}</a>`,
          )
          .join('')}`,
    ).join('\n')}</nav>
</div>`,
    isApi ? API_SCRIPT : undefined,
  );
};

/** For an address of the guide that doesn't exist. */
export const noGuidePage = () =>
  sitePage(
    { title: 'CodeXLogi: página não encontrada', current: '' },
    `<div class="wrap page narrow"><h1>Esta página não existe</h1>
<p>O endereço pode estar incompleto ou ter mudado.</p>
<p><a class="button" href="/guide">Ir para a documentação</a></p></div>`,
  );
