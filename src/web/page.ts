import { createHash } from 'crypto';

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const STYLE = `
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
  input[type=email], input[type=password], input[type=text] {
    width: 100%; font: inherit; padding: 0.7rem 0.9rem;
    border: 2px solid #c8e0c8; border-radius: 12px; background: #fff;
  }
  input:focus-visible, button:focus-visible, a.button:focus-visible { outline: 3px solid #2e7d32; outline-offset: 2px; }
  .consent { display: flex; gap: 0.75rem; align-items: flex-start; margin-top: 1.5rem; font-weight: 400; }
  .consent input { width: 1.4rem; height: 1.4rem; margin-top: 0.2rem; flex: none; accent-color: #2e7d32; }
  .error { color: #b3261e; font-size: 0.95rem; margin: 0.35rem 0 0; min-height: 0; }
  .error:empty { display: none; }
  .trap { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
  button, a.button {
    margin-top: 1.5rem; width: 100%; font: inherit; font-weight: 700;
    color: #fff; background: #2e7d32; border: 0; border-radius: 999px; padding: 0.85rem;
    cursor: pointer;
  }
  button[disabled] { background: #81a784; cursor: default; }
  #status { margin-top: 1.25rem; }
  #status.done { background: #e6f4e6; border-radius: 12px; padding: 1rem; }
  #status.failed { color: #b3261e; }
  noscript p { color: #b3261e; font-weight: 600; margin: 0 0 1.5rem; }
  h2 { font-size: 1.25rem; margin: 2rem 0 0.35rem; }
  a { color: #2e7d32; }
  a.button { display: block; margin: 0 0 1.5rem; text-align: center; text-decoration: none; color: #fff; }
  button.danger { background: #b3261e; }
  button.danger:focus-visible { outline-color: #b3261e; }
`;

/** The script exactly as the page holds it, which is what its hash covers. */
const inline = (script: string) => `\n${script}\n`;

export const scriptTag = (script?: string) =>
  script ? `<script>${inline(script)}</script>\n` : '';

/**
 * The Content-Security-Policy of a page: it runs its own script and nothing
 * else, talks to this API only, and never opens inside another site. Forms
 * are sent by the script, so `form-action` is off: a password can't leave in
 * an address if the script doesn't run. `ownImages` lets it show images of
 * this API.
 */
export const pagePolicy = (script?: string, ownImages = false) =>
  [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    ...(ownImages ? ["img-src 'self'"] : []),
    ...(script
      ? [
          `script-src 'sha256-${createHash('sha256')
            .update(inline(script))
            .digest('base64')}'`,
          "connect-src 'self'",
        ]
      : []),
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

/**
 * A public page of the API. One calm column, no images or outside files,
 * nothing that moves. `body` and `script` are written here, never by a
 * person: what comes from anywhere else goes through escapeHtml.
 */
export const webPage = (title: string, body: string, script?: string) =>
  `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p><a href="/">Ir para o início do site</a></p>
${body}
</main>
${scriptTag(script)}</body>
</html>
`;
