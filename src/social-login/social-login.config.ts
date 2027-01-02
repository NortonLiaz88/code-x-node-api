import { SocialProvider } from '@prisma/client';

export type ProviderKeys = { clientId: string; clientSecret: string };

/** How long a student has to answer the provider's page. */
export const RETURN_MINUTES = 15;
/** How long they then have to type a password or finish signing up. */
export const FINISH_MINUTES = 60;

const withoutSlash = (url: string) => url.replace(/\/+$/, '');

/**
 * Each provider is on only when both of its keys are set, and all are off
 * without PUBLIC_API_URL, the address they send the browser back to. The app
 * shows a button only for the ones that are on.
 */
export const socialLoginConfig = (env = process.env) => {
  const publicUrl = withoutSlash(env.PUBLIC_API_URL ?? '');
  const keys: Partial<Record<SocialProvider, ProviderKeys>> = {};
  for (const provider of Object.values(SocialProvider)) {
    const clientId = env[`${provider.toUpperCase()}_CLIENT_ID`];
    const clientSecret = env[`${provider.toUpperCase()}_CLIENT_SECRET`];
    if (publicUrl && clientId && clientSecret) {
      keys[provider] = { clientId, clientSecret };
    }
  }
  return { publicUrl, keys };
};

export type SocialLoginConfig = ReturnType<typeof socialLoginConfig>;

export const callbackUrl = (publicUrl: string, provider: SocialProvider) =>
  `${publicUrl}/auth/social/${provider}/callback`;
