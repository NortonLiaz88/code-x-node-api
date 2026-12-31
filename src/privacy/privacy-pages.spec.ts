import { deleteAccountPage, privacyPage } from './privacy-pages';
import { PRIVACY_POLICY_SECTIONS } from './privacy-policy';

const textOf = (html: string) =>
  html
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

describe('the public privacy pages', () => {
  it('shows the same policy as the app, every section of it', () => {
    const page = textOf(privacyPage());

    expect(PRIVACY_POLICY_SECTIONS.length).toBeGreaterThan(3);
    for (const { title, text } of PRIVACY_POLICY_SECTIONS) {
      expect(page).toContain(title);
      expect(page).toContain(text);
    }
    expect(page).toContain('href="/apagar-conta"');
  });

  it('says what is deleted and that it cannot be undone, and asks first', () => {
    const page = deleteAccountPage();

    expect(page).toContain('Não dá para desfazer.');
    expect(page).toContain('id="sure" name="sure" type="checkbox" required');
  });

  it('asks for nothing from another site', () => {
    expect(privacyPage() + deleteAccountPage()).not.toMatch(/https?:\/\//);
  });
});
