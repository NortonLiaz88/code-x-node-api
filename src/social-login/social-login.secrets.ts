import { createHash, createHmac, randomBytes } from 'crypto';
import { accessTokenSecret } from 'src/infra/cryptography/token-type';

/** 256 random bits, so a plain hash of one is safe to store. */
export const newSecret = () => randomBytes(32).toString('base64url');

export const hashSecret = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');

/**
 * The PKCE verifier of a trip, made again from its state instead of stored.
 * It needs JWT_SECRET_KEY, so knowing the state is not enough.
 */
export const verifierFor = (state: string) =>
  createHmac('sha256', `social-login-pkce:${accessTokenSecret()}`)
    .update(state)
    .digest('base64url');

export const challengeOf = (verifier: string) =>
  createHash('sha256').update(verifier).digest('base64url');
