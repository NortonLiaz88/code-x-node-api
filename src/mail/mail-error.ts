/**
 * What a log can say of an email that failed. The error's own message is
 * left out: a mail server's refusal quotes the address it refused.
 */
export const mailErrorCode = (err: unknown): string => {
  const { code, responseCode } = (err ?? {}) as {
    code?: unknown;
    responseCode?: unknown;
  };
  const known = [code, responseCode].filter(
    (value) =>
      typeof value === 'number' ||
      (typeof value === 'string' && /^[A-Z0-9_]{1,40}$/.test(value)),
  );
  return known.length ? known.join(' ') : 'no code';
};
