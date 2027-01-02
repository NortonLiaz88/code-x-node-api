import { ExecutionContext } from '@nestjs/common';
import { addressAndEmail } from './email-tracker';
import { studentTracker, tutorQuestionKey } from './student-tracker';

/**
 * Requests per client IP per minute. Behind a reverse proxy, set TRUST_PROXY
 * so the IP is the client's and not the proxy's (see src/main.ts). The
 * tutor's routes count per signed-in student instead: a classroom shares
 * one address.
 */
const MINUTE_MS = 60_000;

export const RATE_LIMIT_MESSAGE =
  'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.';

/** Every route unless it says otherwise. */
export const DEFAULT_RATE_LIMIT = { limit: 300, ttl: MINUTE_MS };

/** Login and password reset: slows down password guessing. */
export const AUTH_RATE_LIMIT = { default: { limit: 10, ttl: MINUTE_MS } };

/** Sign-up: a whole class can do it at once, behind one address. */
export const SIGN_UP_RATE_LIMIT = { default: { limit: 60, ttl: MINUTE_MS } };

/** Signing in with Google, GitHub or Facebook: a class does it together too. */
export const SOCIAL_LOGIN_RATE_LIMIT = {
  default: { limit: 60, ttl: MINUTE_MS },
};

/** Questions to the tutor: each one costs a model call. */
export const TUTOR_RATE_LIMIT = {
  default: {
    limit: 20,
    ttl: MINUTE_MS,
    // For each student, and one count for the two routes that send one.
    getTracker: studentTracker,
    generateKey: tutorQuestionKey,
  },
};

/** New conversations, per student: the app starts one with a first question. */
export const START_SESSION_RATE_LIMIT = {
  default: { limit: 10, ttl: MINUTE_MS, getTracker: studentTracker },
};

/** The public waitlist form: enough for people, too few for a bot. */
export const WAITLIST_RATE_LIMIT = { default: { limit: 5, ttl: MINUTE_MS } };

/** Downloads of the app: a class can install it together, from one address. */
export const APP_DOWNLOAD_RATE_LIMIT = {
  default: { limit: 40, ttl: MINUTE_MS },
};

/** Reports of tutor answers: a student reports a few at most. */
export const REPORT_RATE_LIMIT = { default: { limit: 10, ttl: MINUTE_MS } };

/**
 * Asking for a code to change the email, per student: each one is an email.
 * How many codes a student or a mailbox gets in an hour and in a day is
 * counted in the database (src/email-change).
 */
export const EMAIL_CODE_RATE_LIMIT = {
  default: { limit: 5, ttl: MINUTE_MS, getTracker: studentTracker },
};

/** Typing that code, per student. Each code has its own 5 tries besides. */
export const EMAIL_CODE_TRY_RATE_LIMIT = {
  default: { limit: 10, ttl: MINUTE_MS, getTracker: studentTracker },
};

/**
 * Problem reports, per student: a person writes one at a time. The day's
 * limit is counted from the table (src/problem-reports).
 */
export const PROBLEM_REPORT_RATE_LIMIT = {
  default: { limit: 3, ttl: MINUTE_MS, getTracker: studentTracker },
};

/**
 * Login and asking for a reset link: a class signs in together from one
 * address, so the 10 a minute are for the address and the email together,
 * and the address gets 60 a minute over all emails.
 */
export const LOGIN_RATE_LIMIT = {
  default: { limit: 10, ttl: MINUTE_MS, getTracker: addressAndEmail },
  address: { limit: 60, ttl: MINUTE_MS },
};

// The throttler keeps a route's limit for the count called `name` here.
const hasLimitFor = (name: string, context: ExecutionContext): boolean =>
  Reflect.getMetadata(`THROTTLER:LIMIT${name}`, context.getHandler()) !==
  undefined;

/**
 * The counts every request goes through: `default`, and `address`, a second
 * count per client IP only for the routes that set a limit for it. `default`
 * comes first, so what it refuses doesn't count for the address: many tries
 * on one email stop that email, and not everyone's login from there.
 */
export const THROTTLERS = [
  { name: 'default', ...DEFAULT_RATE_LIMIT },
  {
    name: 'address',
    ...DEFAULT_RATE_LIMIT,
    skipIf: (context: ExecutionContext) => !hasLimitFor('address', context),
  },
];
