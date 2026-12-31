const HOUR_MS = 60 * 60_000;

export const emailChangeConfig = () => ({
  // How long a code works.
  ttlMinutes: 15,
  // Tries at one code, right or wrong. After them the code is dead. The
  // database refuses a sixth too (see the migration `email_change`).
  maxAttempts: 5,
  // Codes one student can ask for, and codes one mailbox can get whatever
  // account asks: in an hour and in a day. Password links have the same
  // limits and a count of their own.
  perHour: 5,
  perDay: 10,
  // Requests and counts of sent codes are deleted after this long.
  keepMs: 24 * HOUR_MS,
});

export type EmailChangeConfig = ReturnType<typeof emailChangeConfig>;
