/**
 * The one address of the person who runs CodeXLogi. Mail for them goes here
 * (problem reports), and it is the address a student can write to.
 */
export const DEFAULT_SUPPORT_EMAIL = 'codextutor.app@gmail.com';

// One address, as the header takes it: nothing that could start a new one.
const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** SUPPORT_EMAIL, or the default when it is unset or not one address. */
export const supportEmail = (env = process.env): string => {
  const address = (env.SUPPORT_EMAIL ?? '').trim();
  return ADDRESS.test(address) ? address : DEFAULT_SUPPORT_EMAIL;
};
