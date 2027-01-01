import { of } from 'rxjs';
import { SocialProvider } from '@prisma/client';
import { SocialProviders } from './providers';
import { callbackUrl, socialLoginConfig } from './social-login.config';
import { challengeOf } from './social-login.secrets';
import { RETURN_PAGE_SCRIPT, returnPage } from './return-page';

const trip = (provider: SocialProvider) => ({
  keys: { clientId: 'id', clientSecret: 'keep-me' },
  redirectUri: callbackUrl('https://api.example.com', provider),
  verifier: 'the-verifier',
});

/** Answers each address with what it is given, and keeps the requests. */
const providersWith = (answers: Record<string, unknown>) => {
  const requests: any[] = [];
  const http = {
    request: (config: any) => {
      requests.push(config);
      const found = Object.keys(answers).find((url) => config.url === url);
      if (!found) throw new Error(`unexpected ${config.url}`);
      return of({ data: answers[found] });
    },
  };
  return { providers: new SocialProviders(http as any), requests };
};

const GITHUB = {
  'https://github.com/login/oauth/access_token': { access_token: 't' },
  'https://api.github.com/user': { id: 42, email: 'public@example.com' },
};

describe('SocialProviders', () => {
  it.each(Object.values(SocialProvider))(
    'sends the student to %s with the state and never the secret',
    (provider) => {
      const { providers } = providersWith({});

      const url = new URL(
        providers.authorizeUrl(provider, 'the-state', trip(provider)),
      );

      expect(url.protocol).toBe('https:');
      expect(url.searchParams.get('state')).toBe('the-state');
      expect(url.searchParams.get('redirect_uri')).toBe(
        `https://api.example.com/auth/social/${provider}/callback`,
      );
      expect(url.href).not.toContain('keep-me');
      expect(url.href).not.toContain('the-verifier');
      if (provider !== 'facebook') {
        expect(url.searchParams.get('code_challenge')).toBe(
          challengeOf('the-verifier'),
        );
      }
    },
  );

  it.each([
    [true, 'ana@example.com'],
    [false, null],
  ])(
    'reads a Google email only when it is verified: %s',
    async (email_verified, email) => {
      const { providers, requests } = providersWith({
        'https://oauth2.googleapis.com/token': { access_token: 't' },
        'https://openidconnect.googleapis.com/v1/userinfo': {
          sub: '108',
          email: 'ana@example.com',
          email_verified,
        },
      });

      await expect(
        providers.account('google', 'code', trip('google')),
      ).resolves.toEqual({ id: '108', email });
      const sent = new URLSearchParams(requests[0].data);
      expect(sent.get('code_verifier')).toBe('the-verifier');
      expect(sent.get('client_secret')).toBe('keep-me');
    },
  );

  it('reads the main verified email of GitHub, not the public one', async () => {
    const { providers } = providersWith({
      ...GITHUB,
      'https://api.github.com/user/emails': [
        { email: 'old@example.com', primary: false, verified: true },
        { email: 'ana@example.com', primary: true, verified: true },
      ],
    });

    await expect(
      providers.account('github', 'code', trip('github')),
    ).resolves.toEqual({ id: '42', email: 'ana@example.com' });
  });

  it('has no GitHub email while the main one is not verified', async () => {
    const { providers } = providersWith({
      ...GITHUB,
      'https://api.github.com/user/emails': [
        { email: 'ana@example.com', primary: true, verified: false },
      ],
    });

    await expect(
      providers.account('github', 'code', trip('github')),
    ).resolves.toEqual({ id: '42', email: null });
  });

  it('accepts a Facebook account without an email', async () => {
    const { providers } = providersWith({
      'https://graph.facebook.com/v25.0/oauth/access_token': {
        access_token: 't',
      },
      'https://graph.facebook.com/v25.0/me?fields=id,email': { id: '9' },
    });

    await expect(
      providers.account('facebook', 'code', trip('facebook')),
    ).resolves.toEqual({ id: '9', email: null });
  });

  it('fails when GitHub answers 200 with an error', async () => {
    const { providers } = providersWith({
      'https://github.com/login/oauth/access_token': {
        error: 'bad_verification_code',
      },
    });

    await expect(
      providers.account('github', 'code', trip('github')),
    ).rejects.toThrow('no access token');
  });
});

describe('which providers are on', () => {
  const google = { GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' };

  it('needs the two keys and the public address', () => {
    const on = (env: Record<string, string>) =>
      Object.keys(socialLoginConfig(env).keys);
    const PUBLIC_API_URL = 'https://api.example.com/';

    expect(on({})).toEqual([]);
    expect(on(google)).toEqual([]);
    expect(on({ PUBLIC_API_URL, GITHUB_CLIENT_ID: 'a' })).toEqual([]);
    expect(on({ PUBLIC_API_URL, ...google })).toEqual(['google']);
    expect(socialLoginConfig({ PUBLIC_API_URL }).publicUrl).toBe(
      'https://api.example.com',
    );
  });
});

describe('the page that goes back to the app', () => {
  it('opens the app with the code, by itself and with a button', () => {
    const page = returnPage({ code: 'abc' });

    expect(page).toContain('href="codex://social-login?code=abc"');
    expect(page).toContain(RETURN_PAGE_SCRIPT);
  });

  it('says that nobody signed in when it was cancelled', () => {
    const page = returnPage({ error: 'cancelled' });

    expect(page).toContain('codex://social-login?error=cancelled');
    expect(page).toContain('Você não entrou.');
  });
});
