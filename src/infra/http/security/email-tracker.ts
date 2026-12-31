import { clientNetwork } from './client-network';

type LoginRequest = { ip?: string; body?: { email?: unknown } };

// Longer than any email address, so the count's key stays small.
const MAX_EMAIL = 320;

/**
 * Who a login attempt counts for: the address (see clientNetwork) and the
 * email it names, in
 * lower case and without the spaces around it. A request with no email, or
 * with something that isn't text, counts with the others like it from the
 * same address.
 */
export const addressAndEmail = (req: LoginRequest): string => {
  const email = req.body?.email;
  const named =
    typeof email === 'string'
      ? email.trim().toLowerCase().slice(0, MAX_EMAIL)
      : '';
  return `${clientNetwork(req.ip)}|${named}`;
};
