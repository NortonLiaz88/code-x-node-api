import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_CONSENT_VERSION,
} from './waitlist-consent';

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * The public waitlist page. One calm column, no images or outside files,
 * nothing that moves. It posts to POST /waitlist and shows the answer.
 */
export const waitlistPage = (): string => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CodeX: lista do teste beta</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 18px;
    line-height: 1.5;
    color: #212121;
    background: #f6faf6;
  }
  main { max-width: 34rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { color: #2e7d32; font-size: 2rem; margin: 0 0 0.5rem; }
  p.lead { margin: 0 0 2rem; color: #424242; }
  form { background: #fff; border: 1px solid #dcebdc; border-radius: 16px; padding: 1.5rem; }
  label { display: block; font-weight: 600; margin: 1.25rem 0 0.35rem; }
  label:first-of-type { margin-top: 0; }
  .optional { font-weight: 400; color: #616161; }
  input[type=email], input[type=text] {
    width: 100%; font: inherit; padding: 0.7rem 0.9rem;
    border: 2px solid #c8e0c8; border-radius: 12px; background: #fff;
  }
  input:focus-visible, button:focus-visible { outline: 3px solid #2e7d32; outline-offset: 2px; }
  .consent { display: flex; gap: 0.75rem; align-items: flex-start; margin-top: 1.5rem; font-weight: 400; }
  .consent input { width: 1.4rem; height: 1.4rem; margin-top: 0.2rem; flex: none; accent-color: #2e7d32; }
  .error { color: #b3261e; font-size: 0.95rem; margin: 0.35rem 0 0; min-height: 0; }
  .error:empty { display: none; }
  .trap { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
  button {
    margin-top: 1.5rem; width: 100%; font: inherit; font-weight: 700;
    color: #fff; background: #2e7d32; border: 0; border-radius: 999px; padding: 0.85rem;
    cursor: pointer;
  }
  button[disabled] { background: #81a784; cursor: default; }
  #status { margin-top: 1.25rem; }
  #status.done { background: #e6f4e6; border-radius: 12px; padding: 1rem; }
  #status.failed { color: #b3261e; }
</style>
</head>
<body>
<main>
  <h1>CodeX</h1>
  <p class="lead">Um tutor de programação no celular, calmo e acessível, pensado primeiro para estudantes autistas e aberto a quem quer aprender a programar. Entre na lista e avisamos você quando houver vaga no teste beta.</p>

  <form id="waitlist" novalidate>
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required aria-describedby="email-error">
    <p class="error" id="email-error"></p>

    <label for="name">Nome <span class="optional">(opcional)</span></label>
    <input id="name" name="name" type="text" autocomplete="given-name" maxlength="80" aria-describedby="name-error">
    <p class="error" id="name-error"></p>

    <label for="source">Como conheceu o CodeX? <span class="optional">(opcional)</span></label>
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
  </form>
</main>
<script>
  (function () {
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
  })();
</script>
</body>
</html>
`;
