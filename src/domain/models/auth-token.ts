import { Role } from '@prisma/client';

export interface AuthToken {
  token: string;
  refreshToken: string;
}

/** Who a token is for: only what the API and the app read from it. */
export interface TokenPayload {
  id: number;
  role?: Role;
  profile?: { id: number } | null;
}

export interface JwtTokenContent {
  payload: TokenPayload;
  type?: string;
  /** User.tokenVersion at issue; absent in a token from before it existed. */
  ver?: number;
  /** The login the token comes from. */
  sid?: string;
  /** When the password was typed, in seconds since 1970. */
  auth?: number;
  iat: number;
  exp?: number;
}
