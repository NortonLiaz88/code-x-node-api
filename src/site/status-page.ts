import { sitePage } from './site-page';

/**
 * Reads GET /health and says it in words. With no answer at all, the page
 * was open before the server or the connection stopped.
 */
export const STATUS_SCRIPT = `  (function () {
    var texts = {
      ok: ['Tudo no ar', 'As contas e as lições estão funcionando, e o tutor está ligado.'],
      degraded: ['O tutor está fora do ar', 'As lições e a sua conta funcionam. Tente conversar com o tutor mais tarde.'],
      down: ['O serviço está com problema', 'O app pode não funcionar agora. Tente de novo em alguns minutos.'],
      unreachable: ['Não conseguimos falar com o servidor', 'Ele pode estar desligado, ou a sua internet pode ter caído. Tente de novo em alguns minutos.']
    };
    var words = { up: 'No ar', down: 'Fora do ar' };
    var again = document.getElementById('again');
    function show(status, checks) {
      document.getElementById('state').className = 'state ' + status;
      document.getElementById('title').textContent = texts[status][0];
      document.getElementById('detail').textContent = texts[status][1];
      ['postgres', 'mongo', 'tutor'].forEach(function (name) {
        document.getElementById(name).textContent = words[checks[name]] || 'Sem resposta';
      });
      document.getElementById('when').textContent = 'Verificado às ' +
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '.';
    }
    // Not "disabled", which would take the keyboard's focus away.
    var busy = false;
    function setBusy(value) {
      busy = value;
      again.setAttribute('aria-disabled', String(value));
    }
    function check() {
      if (busy) return;
      setBusy(true);
      fetch('/health', { cache: 'no-store' })
        .then(function (response) { return response.json(); })
        .then(function (report) {
          if (!Object.prototype.hasOwnProperty.call(texts, report.status)) throw new Error();
          show(report.status, report.checks);
        })
        .catch(function () { show('unreachable', {}); })
        .then(function () { setBusy(false); });
    }
    again.addEventListener('click', check);
    again.hidden = false;
    check();
  })();`;

export const statusPage = () =>
  sitePage(
    { title: 'CodeXLogi: estado do serviço', current: '/status' },
    `<div class="wrap page narrow">
<h1>Estado do serviço</h1>
<noscript><p>Esta página precisa de JavaScript para verificar o serviço.</p></noscript>
<div id="state" class="state" role="status"><p><strong id="title">Verificando</strong><span id="detail">Isso leva alguns segundos.</span></p></div>
<ul class="parts">
<li><strong>Contas e progresso</strong><span id="postgres">Verificando</span></li>
<li><strong>Lições e conversas</strong><span id="mongo">Verificando</span></li>
<li><strong>Tutor</strong><span id="tutor">Verificando</span></li>
</ul>
<p class="row"><button id="again" type="button" hidden>Verificar de novo</button><span id="when"></span></p>
</div>`,
    STATUS_SCRIPT,
  );
