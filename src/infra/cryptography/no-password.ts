/**
 * What User.password holds when the student signs in only with Google, GitHub
 * or Facebook. It is not a bcrypt hash, so no password matches it. A reset
 * link by email replaces it with a real one.
 */
export const NO_PASSWORD = '!';

export const hasPassword = (stored: string) => stored !== NO_PASSWORD;
