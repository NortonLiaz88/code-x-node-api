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

/** Login, sign-up and password reset: slows down password guessing. */
export const AUTH_RATE_LIMIT = { default: { limit: 10, ttl: MINUTE_MS } };

/**
 * Questions to the tutor, per student: each one costs a model call. The two
 * routes that send a question share the count.
 */
export const TUTOR_RATE_LIMIT = {
  default: {
    limit: 20,
    ttl: MINUTE_MS,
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

/** Reports of tutor answers: a student reports a few at most. */
export const REPORT_RATE_LIMIT = { default: { limit: 10, ttl: MINUTE_MS } };
