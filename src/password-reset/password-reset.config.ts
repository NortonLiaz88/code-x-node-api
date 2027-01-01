const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const resetConfig = (env = process.env) => ({
  // How long a reset link works.
  ttlMinutes: positiveInt(env.RESET_TOKEN_TTL_MINUTES, 30),
  // Where the link of the email goes: the page of this API that opens the app
  // (https), or the app itself.
  linkBase: env.RESET_PASSWORD_URL || 'codex://reset-password',
});

/**
 * A browser never sends what comes after the #, so on a web address the token
 * stays out of the logs of the API and of whoever carries its traffic.
 */
export const resetLink = (base: string, token: string) =>
  `${base}${/^https?:/i.test(base) ? '#' : '?'}token=${token}`;
