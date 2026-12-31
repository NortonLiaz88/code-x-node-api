/**
 * Where a student writes when the app can't help: the one place this address
 * is written. SUPPORT_EMAIL changes it.
 */
export const supportEmail = (env = process.env): string =>
  env.SUPPORT_EMAIL?.trim() || 'codextutor.app@gmail.com';
