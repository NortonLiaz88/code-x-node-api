import { webPage } from 'src/web/page';

export const RESET_PAGE_SCRIPT = `  (function () {
    var open = document.getElementById('open');
    var ready = document.getElementById('ready');
    var broken = document.getElementById('broken');
    function read() {
      var found = /^#token=([A-Za-z0-9_-]{1,200})$/.exec(location.hash);
      ready.hidden = !found;
      broken.hidden = !!found;
      if (found) open.href = 'codex://reset-password?token=' + found[1];
      else open.removeAttribute('href');
    }
    // A second link opened in the same tab changes only the part after the #.
    window.addEventListener('hashchange', read);
    read();
  })();`;

/**
 * Where the link of the reset email goes. Gmail makes a link only of an
 * address that starts with https, so this page is the step between the email
 * and the app. The password itself is changed in the app.
 */
export const resetPage = (): string =>
  webPage(
    'CodeXLogi: criar uma nova senha',
    `  <h1>Criar uma nova senha</h1>

  <noscript><p>Esta página precisa de JavaScript para abrir o aplicativo. Ative o JavaScript e abra o link de novo.</p></noscript>

  <div id="ready" hidden>
    <p class="lead">Abra o aplicativo CodeXLogi para escolher a nova senha.</p>
    <a id="open" class="button">Abrir o CodeXLogi</a>
    <p>Nada aconteceu? Veja se você está no celular em que o CodeXLogi está instalado. Se não estiver, abra o email nesse celular e toque no link de novo.</p>
    <p>O CodeXLogi abriu já na sua conta? Saia da conta no aplicativo e toque no botão de novo.</p>
  </div>

  <div id="broken" hidden>
    <p class="lead">Este link está incompleto.</p>
    <p>Abra de novo o link do email. Se não der certo, peça outro: no aplicativo, na tela de entrada, toque em "Esqueci minha senha".</p>
  </div>`,
    RESET_PAGE_SCRIPT,
  );
