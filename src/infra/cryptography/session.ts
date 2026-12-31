import { randomUUID } from 'crypto';

/**
 * How long a student stays signed in without typing the password again, in
 * days. Each refresh token is traded for a new one when it is used; this is
 * the limit for the whole chain, counted from the login. It is long on
 * purpose: a login screen that appears by itself is a surprise, and a
 * password change ends the sessions anyway.
 */
export const REFRESH_MAX_AGE_DAYS = 180;
export const REFRESH_MAX_AGE_SECONDS = REFRESH_MAX_AGE_DAYS * 24 * 60 * 60;

/**
 * One refresh token's own life, in days: how long a student can stay away
 * from the app and still be signed in when they come back.
 */
export const REFRESH_TOKEN_DAYS = 30;
export const REFRESH_TOKEN_SECONDS = REFRESH_TOKEN_DAYS * 24 * 60 * 60;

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

/** What a session check reads from the account. */
export interface SessionState {
  tokenVersion: number;
  keptSessionId: string | null;
  createdAt: Date;
}

/** What a session check reads from a token, access or refresh. */
export interface SessionClaims {
  ver?: number;
  sid?: string;
  auth?: number;
  iat?: number;
}

/**
 * Whether the session a token comes from is over: the password changed in
 * another session since, or the token is older than the account it names.
 * A token from before versions existed counts as the first version.
 */
export const sessionEnded = (
  account: SessionState,
  claims: SessionClaims,
): boolean => {
  const sameVersion = (claims.ver ?? 0) === account.tokenVersion;
  const keptSession = !!claims.sid && claims.sid === account.keptSessionId;
  const olderThanAccount =
    inSeconds(account.createdAt) > (claims.auth ?? claims.iat);
  return (!sameVersion && !keptSession) || olderThanAccount;
};
