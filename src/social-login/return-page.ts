import { webPage } from 'src/web/page';
import { Return } from './social-login.service';

export const RETURN_PAGE_SCRIPT = `  location.replace(document.getElementById('open').href);`;

/**
 * Where the browser lands after Google, GitHub or Facebook. It opens the app
 * by itself; a browser that wants a tap first has the button.
 */
export const returnPage = (result: Return): string => {
  const query =
    'code' in result ? `code=${result.code}` : `error=${result.error}`;
  const text =
    'code' in result
      ? 'Pronto. Agora volte para o aplicativo.'
      : 'Você não entrou. Volte para o aplicativo para tentar de novo.';
  return webPage(
    'CodeXLogi: voltar para o aplicativo',
    `  <h1>Volte para o CodeXLogi</h1>
  <p class="lead">${text}</p>
  <a id="open" class="button" href="codex://social-login?${query}">Abrir o CodeXLogi</a>`,
    RETURN_PAGE_SCRIPT,
  );
};
