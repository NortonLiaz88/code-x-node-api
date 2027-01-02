import { escapeHtml, webPage } from 'src/web/page';
import { POLICY_FACTS, PRIVACY_POLICY_SECTIONS } from './privacy-policy';

/** The privacy policy for who isn't in the app. Google Play asks for it. */
export const privacyPage = (): string =>
  webPage(
    'CodeXLogi: política de privacidade',
    `  <h1>Política de privacidade</h1>
  <p class="lead">Esta é a política do aplicativo CodeXLogi.</p>
${PRIVACY_POLICY_SECTIONS.map(
  ({ title, text }) =>
    `  <h2>${escapeHtml(title)}</h2>\n  <p>${escapeHtml(text)}</p>`,
).join('\n')}
  <h2>Apagar sua conta</h2>
  <p>Você pode apagar sua conta no aplicativo ou <a href="/delete-account">nesta página</a>.</p>`,
  );

export const DELETE_ACCOUNT_SCRIPT = `  (function () {
    var form = document.getElementById('delete');
    var button = form.querySelector('button');
    var status = document.getElementById('status');
    function say(kind, text) {
      status.className = kind;
      status.textContent = text;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      say('', '');
      var email = document.getElementById('email').value.trim();
      var password = document.getElementById('password').value;
      if (!email || !password) {
        say('failed', 'Escreva o email e a senha da conta.');
        return;
      }
      if (!document.getElementById('sure').checked) {
        say('failed', 'Marque a caixa para confirmar que quer apagar a conta.');
        return;
      }
      button.disabled = true;
      fetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password })
      })
        .then(function (response) {
          if (response.status === 429) {
            throw { said: 'Muitas tentativas. Espere um minuto e tente de novo.' };
          }
          if (response.status >= 400 && response.status < 500) {
            throw { said: 'O email ou a senha não está certo. Nada foi apagado.' };
          }
          if (!response.ok) throw {};
          return response.json();
        })
        .then(function (session) {
          return fetch('/me', {
            method: 'DELETE',
            headers: { Authorization: 'Bearer ' + session.token }
          });
        })
        .then(function (response) {
          if (!response.ok) throw {};
          form.reset();
          form.hidden = true;
          say('done', 'Sua conta e seus dados foram apagados.');
          status.focus();
        })
        .catch(function (error) {
          say('failed', (error && error.said) || 'Não deu para apagar agora. Tente de novo em alguns minutos.');
        })
        .then(function () { button.disabled = false; });
    });
  })();`;

/**
 * Deletes an account without the app. Google Play asks for a page like this
 * from every app with accounts. It signs in and calls DELETE /me, as the app
 * does, so there is one way to delete an account and one set of limits.
 */
export const deleteAccountPage = (): string =>
  webPage(
    'CodeXLogi: apagar minha conta',
    `  <h1>Apagar minha conta</h1>
  <p class="lead">Use esta página se você não tem mais o aplicativo CodeXLogi. No aplicativo, abra Conta e toque em "Apagar minha conta".</p>

  <noscript><p>Esta página precisa de JavaScript para apagar a conta. Ative o JavaScript ou use o aplicativo.</p></noscript>

  <form id="delete" method="post" novalidate>
    <p style="margin-top: 0">Isto apaga sua conta, suas respostas, seu progresso e suas conversas com o tutor. Não dá para desfazer. As cópias de segurança do servidor são apagadas em até 14 dias.</p>

    <label for="email">Email da conta</label>
    <input id="email" name="email" type="email" autocomplete="username" required>

    <label for="password">Senha</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>

    <label class="consent" for="sure">
      <input id="sure" name="sure" type="checkbox" required>
      <span>Quero apagar minha conta e todos os meus dados.</span>
    </label>

    <button type="submit" class="danger">Apagar minha conta</button>
    <p>Esqueceu a senha? No aplicativo, na tela de entrada, toque em "Esqueci minha senha".</p>
    <p>Entra com Google, GitHub ou Facebook e não tem senha? Escreva para ${escapeHtml(
      POLICY_FACTS.contact,
    )} usando o email da conta e peça para apagar.</p>
  </form>
  <p id="status" role="status" aria-live="polite" tabindex="-1"></p>`,
    DELETE_ACCOUNT_SCRIPT,
  );
