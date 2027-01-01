import { escapeHtml, webPage } from 'src/web/page';
import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_CONSENT_VERSION,
} from './waitlist-consent';

const BODY = `  <h1>CodeXLogi</h1>
  <p class="lead">Um tutor de programação no celular, calmo e acessível, pensado primeiro para estudantes autistas e aberto a quem quer aprender a programar. Entre na lista e avisamos você quando houver vaga no teste beta.</p>

  <noscript><p>Esta página precisa de JavaScript para enviar seu email.</p></noscript>

  <form id="waitlist" method="post" novalidate>
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required aria-describedby="email-error">
    <p class="error" id="email-error"></p>

    <label for="name">Nome <span class="optional">(opcional)</span></label>
    <input id="name" name="name" type="text" autocomplete="given-name" maxlength="80" aria-describedby="name-error">
    <p class="error" id="name-error"></p>

    <label for="source">Como conheceu o CodeXLogi? <span class="optional">(opcional)</span></label>
    <input id="source" name="source" type="text" maxlength="200" aria-describedby="source-error">
    <p class="error" id="source-error"></p>

    <div class="trap" aria-hidden="true">
      <label for="website">Deixe em branco</label>
      <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
    </div>

    <label class="consent" for="consent">
      <input id="consent" name="consent" type="checkbox" required aria-describedby="consentVersion-error">
      <span>${escapeHtml(WAITLIST_CONSENT_TEXT)}</span>
    </label>
    <p class="error" id="consentVersion-error"></p>

    <button type="submit">Entrar na lista</button>
    <p id="status" role="status" aria-live="polite"></p>
  </form>`;

export const WAITLIST_SCRIPT = `  (function () {
    var form = document.getElementById('waitlist');
    var button = form.querySelector('button');
    var status = document.getElementById('status');
    var fields = ['email', 'name', 'source', 'consentVersion'];
    function value(id) { return document.getElementById(id).value; }

    function showErrors(list) {
      fields.forEach(function (field) {
        document.getElementById(field + '-error').textContent = '';
      });
      (list || []).forEach(function (item) {
        var box = document.getElementById(item.field + '-error');
        if (box && !box.textContent) box.textContent = item.message;
      });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      status.className = '';
      status.textContent = '';
      var consent = document.getElementById('consent').checked;
      if (!consent) {
        showErrors([{ field: 'consentVersion', message: 'Aceite o uso dos seus dados para entrar na lista.' }]);
        return;
      }
      showErrors([]);
      button.disabled = true;
      fetch('/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: value('email'),
          name: value('name'),
          source: value('source'),
          website: value('website'),
          consentVersion: ${JSON.stringify(WAITLIST_CONSENT_VERSION)}
        })
      })
        .then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (body) {
            if (response.ok) {
              form.querySelectorAll('input, label, .error').forEach(function (el) { el.hidden = true; });
              button.hidden = true;
              status.className = 'done';
              status.textContent = body.message;
            } else if (response.status === 400 && body.fields) {
              showErrors(body.fields);
            } else if (response.status === 429) {
              status.className = 'failed';
              status.textContent = body.message || 'Muitas tentativas. Espere um minuto e tente de novo.';
            } else {
              throw new Error();
            }
          });
        })
        .catch(function () {
          status.className = 'failed';
          status.textContent = 'Não deu para enviar agora. Confira a conexão e tente de novo.';
        })
        .then(function () { button.disabled = false; });
    });
  })();`;

/** The public waitlist page. It posts to POST /waitlist and shows the answer. */
export const waitlistPage = (): string =>
  webPage('CodeXLogi: lista do teste beta', BODY, WAITLIST_SCRIPT);
