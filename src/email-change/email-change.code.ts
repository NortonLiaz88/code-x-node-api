import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { accessTokenSecret } from 'src/infra/cryptography/token-type';

/**
 * Six digits have a million values, so a plain hash of a code says which
 * code it is. These hashes are keyed: the key comes from JWT_SECRET_KEY,
 * which is never in the database, and each use has its own label, so a hash
 * made here is nothing anywhere else.
 */
const keyed = (label: string, value: string, secret = accessTokenSecret()) => {
  if (!secret) throw new Error('JWT_SECRET_KEY must be set');
  const key = createHmac('sha256', secret).update(label).digest();
  return createHmac('sha256', key).update(value).digest('hex');
};

export const sameAddress = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** A code of six digits, each value as likely as the others. */
export const newCode = (): string =>
  String(randomInt(1_000_000)).padStart(6, '0');

/**
 * What is stored of a code. The account and the new email are part of it:
 * the same digits are another hash for another account or another address.
 */
export const hashCode = (code: string, userId: number, newEmail: string) =>
  keyed(
    'email-change-code',
    `${userId}\n${newEmail.trim().toLowerCase()}\n${code}`,
  );

export const sameHash = (a: string, b: string) => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * What counts the emails one mailbox gets, without keeping its address.
 * Codes and password links are other hashes, and so other counts: anyone
 * can ask for a password link, and that must not use up a student's codes.
 */
export const hashAddress = (email: string, sent: 'code' | 'link' = 'code') =>
  keyed(`email-${sent}-address`, email.trim().toLowerCase());

/** `a***@example.com`: enough to know which mailbox, not to learn it. */
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
};
