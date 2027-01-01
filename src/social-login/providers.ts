import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { SocialProvider } from '@prisma/client';
import { AxiosRequestConfig } from 'axios';
import { firstValueFrom } from 'rxjs';
import { ProviderKeys } from './social-login.config';
import { challengeOf } from './social-login.secrets';

/** All that is read from a provider. Its access token is used once, here. */
export type ProviderAccount = { id: string; email: string | null };

type Trip = {
  keys: ProviderKeys;
  redirectUri: string;
  verifier: string;
};

const FACEBOOK_VERSION = 'v25.0';

// Facebook documents PKCE only together with its ID tokens, so it has none.
const AUTHORIZE: Record<
  SocialProvider,
  { url: string; params: Record<string, string>; pkce: boolean }
> = {
  google: {
    url: 'https://accounts.google.com/o/oauth2/v2/auth',
    // Asks which account every time: a phone can be shared.
    params: { scope: 'openid email', prompt: 'select_account' },
    pkce: true,
  },
  github: {
    url: 'https://github.com/login/oauth/authorize',
    params: { scope: 'user:email', prompt: 'select_account' },
    pkce: true,
  },
  facebook: {
    url: `https://www.facebook.com/${FACEBOOK_VERSION}/dialog/oauth`,
    params: { scope: 'email' },
    pkce: false,
  },
};

const TOKEN: Record<SocialProvider, string> = {
  google: 'https://oauth2.googleapis.com/token',
  github: 'https://github.com/login/oauth/access_token',
  facebook: `https://graph.facebook.com/${FACEBOOK_VERSION}/oauth/access_token`,
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

@Injectable()
export class SocialProviders {
  constructor(private readonly http: HttpService) {}

  authorizeUrl(
    provider: SocialProvider,
    state: string,
    { keys, redirectUri, verifier }: Trip,
  ): string {
    const { url, params, pkce } = AUTHORIZE[provider];
    return `${url}?${new URLSearchParams({
      client_id: keys.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
      ...params,
      ...(pkce && {
        code_challenge: challengeOf(verifier),
        code_challenge_method: 'S256',
      }),
    })}`;
  }

  /** Who came back. Throws when the provider refuses or can't be reached. */
  async account(
    provider: SocialProvider,
    code: string,
    { keys, redirectUri, verifier }: Trip,
  ): Promise<ProviderAccount> {
    const body = new URLSearchParams({
      client_id: keys.clientId,
      client_secret: keys.clientSecret,
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      ...(AUTHORIZE[provider].pkce && { code_verifier: verifier }),
    });
    const { access_token: token } = await this.ask<{ access_token?: string }>({
      method: 'POST',
      url: TOKEN[provider],
      data: body.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    // GitHub answers 200 with an `error` when it refuses the code.
    if (!token) throw new Error('no access token');

    const account = await this.read(provider, token);
    if (!account.id) throw new Error('no account id');
    return account;
  }

  private async read(
    provider: SocialProvider,
    token: string,
  ): Promise<ProviderAccount> {
    const get = <T>(url: string) =>
      this.ask<T>({ url, headers: { Authorization: `Bearer ${token}` } });
    switch (provider) {
      case 'google': {
        const user = await get<any>(
          'https://openidconnect.googleapis.com/v1/userinfo',
        );
        return {
          id: text(user.sub),
          email:
            String(user.email_verified) === 'true' ? text(user.email) : null,
        };
      }
      case 'github': {
        const user = await get<any>('https://api.github.com/user');
        const emails = await get<any[]>('https://api.github.com/user/emails');
        const main = emails.find((email) => email.primary && email.verified);
        return {
          id: user.id ? String(user.id) : null,
          email: text(main?.email),
        };
      }
      case 'facebook': {
        // No email when the account has only a phone, or the student said no.
        const user = await get<any>(
          `https://graph.facebook.com/${FACEBOOK_VERSION}/me?fields=id,email`,
        );
        return { id: text(user.id), email: text(user.email) };
      }
    }
  }

  private async ask<T>(config: AxiosRequestConfig): Promise<T> {
    const { data } = await firstValueFrom(
      this.http.request<T>({
        timeout: 10_000,
        maxRedirects: 0,
        ...config,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CodeXLogi',
          ...config.headers,
        },
      }),
    );
    return data;
  }
}
