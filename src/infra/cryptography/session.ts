import { randomUUID } from 'crypto';

/**
 * How long a student stays signed in without typing the password again, in
 * days. Each refresh token lasts one day and is traded for a new one; this is
 * the limit for the whole chain, counted from the login. It is long on
 * purpose: a login screen that appears by itself is a surprise, and a
 * password change ends the sessions anyway.
 */
export const REFRESH_MAX_AGE_DAYS = 180;
export const REFRESH_MAX_AGE_SECONDS = REFRESH_MAX_AGE_DAYS * 24 * 60 * 60;

/** One refresh token's own life, in seconds. */
export const REFRESH_TOKEN_SECONDS = 24 * 60 * 60;

/** What a token pair says about the login it comes from. */
export interface TokenSession {
  /** User.tokenVersion when the pair was issued. */
  version: number;
  /** The same for every pair of one login. */
  sessionId: string;
  /** When the password was typed, in seconds since 1970. */
  authenticatedAt: number;
}

export const inSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

/** The session a login starts. */
export const newSession = (version: number, now: Date): TokenSession => ({
  version,
  sessionId: randomUUID(),
  authenticatedAt: inSeconds(now),
});

/**
 * What to write on the user together with a new password: every session ends
 * except, when given, the one that changed it.
 */
export const endOtherSessions = (keepSessionId?: string) => ({
  tokenVersion: { increment: 1 },
  keptSessionId: keepSessionId ?? null,
});
