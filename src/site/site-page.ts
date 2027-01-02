import { escapeHtml, scriptTag } from 'src/web/page';

const STYLE = `
  :root { color-scheme: light; --ink: #081340; --text: #3d4870; --line: #dde3ef; --ground: #f6f8fc; --green: #2e7d32; --mint: #e8f5e9; }
  * { box-sizing: border-box; min-width: 0; }
  [hidden] { display: none !important; }
  body { margin: 0; background: #fff; color: var(--text); font: 1.0625rem/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  h1, h2, h3, strong, th { color: var(--ink); }
  h1 { font-size: clamp(2rem, 5vw, 2.75rem); line-height: 1.12; margin: 0 0 1rem; text-wrap: balance; }
  h2 { font-size: 1.6rem; line-height: 1.25; margin: 2.5rem 0 0.6rem; }
  h3 { font-size: 1.1rem; margin: 1.25rem 0 0.4rem; }
  p, ul, ol { max-width: 68ch; margin: 0 0 1rem; }
  li { margin-bottom: 0.4rem; }
  a { color: var(--green); }
  :focus-visible { outline: 3px solid var(--green); outline-offset: 3px; border-radius: 6px; }
  .skip { position: absolute; left: -10000px; }
  .skip:focus { left: 1rem; top: 1rem; background: #fff; padding: 0.75rem; }
  .wrap { max-width: 72.5rem; margin: 0 auto; padding-inline: 1.25rem; }
  header { border-bottom: 1px solid var(--line); }
  header .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.5rem; padding-block: 0.6rem; }
  header nav { display: flex; flex-wrap: wrap; }
  header a { min-height: 48px; display: flex; align-items: center; padding: 0 0.75rem; font-weight: 700; color: var(--text); text-decoration: none; border-radius: 24px; }
  header a.brand { gap: 0.6rem; padding-left: 0; margin-right: auto; font-size: 1.35rem; color: var(--ink); }
  header a[aria-current], .menu a[aria-current] { background: var(--mint); color: var(--green); text-decoration: underline; }
  .button, button { font: inherit; font-weight: 700; min-height: 48px; padding: 0.5rem 1.4rem; border-radius: 24px; border: 2px solid var(--green); background: #fff; color: var(--green); cursor: pointer; display: inline-flex; align-items: center; text-decoration: none; }
  button[aria-disabled=true] { opacity: 0.6; cursor: default; }
  .button.main { background: var(--green); color: #fff; }
  .row { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
  .hero { background: var(--mint); }
  .hero .wrap { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: 2.5rem; align-items: end; padding-top: 3.5rem; }
  .hero .say { padding-bottom: 3.5rem; font-size: 1.2rem; }
  .phone { display: flex; justify-content: center; overflow: hidden; }
  .phone img { display: block; width: 290px; height: auto; align-self: flex-start; border: 8px solid var(--ink); border-radius: 34px; }
  .hero .phone { height: 430px; }
  .access { background: var(--ink); color: #dde3ef; }
  .access .wrap { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 3rem; align-items: center; padding-block: 4rem; }
  .access h2, .features h2, .videos h2 { font-size: clamp(1.9rem, 4vw, 2.5rem); margin: 0 0 1rem; }
  .access h2, .access li strong { color: #fff; }
  .access p { font-size: 1.15rem; }
  .access ul { list-style: none; padding: 0; margin: 2rem 0; max-width: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.5rem 2rem; }
  .access li { margin: 0; }
  .access li strong { display: block; font-size: 1.2rem; }
  .access .phone img { border-color: #3d4870; }
  .access :focus-visible { outline-color: #fff; }
  .features { padding-block: 4rem 1rem; }
  .feature { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3rem; align-items: center; margin-top: 2rem; }
  .feature .phone { background: var(--mint); border-radius: 28px; height: 440px; padding-top: 2.5rem; }
  .feature .phone.end { align-items: flex-end; padding: 0 0 2.5rem; }
  .feature .phone.end img { align-self: flex-end; }
  .videos { padding-block: 4rem 1rem; }
  .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2rem 3rem; margin-top: 2rem; }
  .pair h3 { font-size: 1.4rem; line-height: 1.2; margin: 1rem 0 0.4rem; }
  .soon { display: grid; place-items: center; aspect-ratio: 16 / 9; margin: 0; border: 2px dashed var(--ink); border-radius: 28px; font-weight: 700; }
  .feature h3 { font-size: 1.7rem; line-height: 1.2; margin: 0 0 0.6rem; }
  .feature p { font-size: 1.15rem; }
  @media (min-width: 601px) { .feature:nth-of-type(odd) .phone { order: -1; } }
  .doors { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2.25rem; padding-block: 1rem 4rem; }
  .doors ul { padding: 0; list-style: none; }
  .doors li a { display: flex; align-items: center; min-height: 48px; font-weight: 700; border-bottom: 1px solid var(--line); }
  .page { padding-block: 2.75rem 4.5rem; }
  .narrow { max-width: 47.5rem; }
  .guide { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: 3.5rem; }
  /* The text comes first in the page, so on a phone the menu is after it. */
  .guide article { grid-column: 2; grid-row: 1; }
  .menu { grid-column: 1; grid-row: 1; }
  .menu strong { display: block; margin: 0.9rem 0 0.25rem; }
  .menu strong:first-child { margin-top: 0; }
  .menu a { display: flex; align-items: center; min-height: 48px; padding: 0 0.75rem; text-decoration: none; color: var(--text); border-radius: 10px; font-weight: 600; }
  code { font: 0.92em ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; color: var(--ink); }
  pre { margin: 0 0 1rem; background: var(--ground); border: 1px solid var(--line); border-radius: 12px; padding: 0.9rem 1rem; overflow-x: auto; line-height: 1.55; }
  pre code { overflow-wrap: normal; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 1rem; }
  th, td { text-align: left; padding: 0.6rem 0.75rem 0.6rem 0; border-bottom: 1px solid var(--line); vertical-align: top; }
  label { display: block; font-weight: 700; color: var(--ink); margin: 1.1rem 0 0.4rem; }
  input { font: inherit; width: 100%; max-width: 26rem; min-height: 48px; padding: 0.5rem 0.9rem; border: 2px solid #8792b0; border-radius: 12px; color: var(--ink); background: #fff; }
  details { border-top: 1px solid var(--line); }
  details:last-of-type { border-bottom: 1px solid var(--line); }
  summary { padding: 0.9rem 0.25rem; cursor: pointer; }
  summary code { font-weight: 700; }
  summary .verb { display: inline-block; min-width: 3.6rem; text-align: center; border-radius: 8px; padding: 0.1rem 0.4rem; margin-right: 0.4rem; font-size: 0.9rem; background: #e6ecff; color: #1f3a93; }
  summary .POST { background: var(--mint); color: #1b5e20; }
  summary .what { display: block; margin-top: 0.2rem; }
  .inside { padding: 0 0.25rem 1.5rem; }
  .state { display: flex; gap: 1.1rem; align-items: center; background: var(--mint); border-radius: 18px; padding: 1.4rem; margin-bottom: 1.25rem; }
  .state.degraded { background: #fff3dc; }
  .state.down, .state.unreachable { background: #fce8e6; }
  .state p { margin: 0; }
  .state strong { font-size: 1.4rem; display: block; }
  .parts { list-style: none; padding: 0; max-width: none; }
  .parts li { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; justify-content: space-between; padding: 1rem 0; border-bottom: 1px solid var(--line); margin: 0; }
  footer { background: var(--ink); color: #dde3ef; padding: 2rem 0; }
  footer a { color: #fff; display: inline-flex; min-height: 48px; align-items: center; margin-right: 1.5rem; }
  footer p { margin: 0.5rem 0 0; }
  @media (max-width: 860px) {
    .guide, .doors, .access .wrap { grid-template-columns: minmax(0, 1fr); gap: 0; }
    .guide article, .menu { grid-column: 1; grid-row: auto; }
    .menu { border-top: 1px solid var(--line); margin-top: 2.5rem; padding-top: 1.5rem; }
  }
  @media (max-width: 600px) {
    .access ul, .feature, .pair { grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
    .hero .wrap { grid-template-columns: minmax(0, 1fr); gap: 1.5rem; padding-top: 2.25rem; }
    .hero .say { padding-bottom: 0; }
    .hero .phone { height: 300px; }
  }
`;

const LINKS = [
  ['/guide', 'Documentação'],
  ['/guide/api', 'API'],
  ['/status', 'Estado'],
  ['/waitlist', 'Entrar no beta'],
];

/**
 * A page of the site, with its menu and footer. Like webPage, it asks for
 * nothing from another site, and `body` is written here, never by a person.
 */
export const sitePage = (
  { title, current }: { title: string; current: string },
  body: string,
  script?: string,
) => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/site/favicon.svg" type="image/svg+xml">
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#main">Ir para o conteúdo</a>
<header><div class="wrap">
<a class="brand" href="/"><img src="/site/favicon.svg" alt="" width="34" height="34">CodeXLogi</a>
<nav aria-label="Principal">${LINKS.map(
  ([path, name]) =>
    `<a href="${path}"${
      path === current ? ' aria-current="page"' : ''
    }>${name}</a>`,
).join('')}</nav>
</div></header>
<main id="main" tabindex="-1">
${body}
</main>
<footer><div class="wrap">
<a href="/privacy">Política de privacidade</a>
<a href="/delete-account">Apagar minha conta</a>
<a href="https://doi.org/10.5753/sbie.2024.242533">Artigo (SBIE 2024)</a>
<a href="https://github.com/NortonLiaz88/code-x">Código no GitHub</a>
</div></footer>
${scriptTag(script)}</body>
</html>
`;
