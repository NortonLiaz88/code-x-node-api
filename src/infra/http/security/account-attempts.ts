import { HttpException, HttpStatus, Injectable, Module } from '@nestjs/common';
import { createHmac, randomBytes } from 'crypto';
import { clientNetwork } from './client-network';

/** Refused logins one email can have, over all addresses, in the window. */
export const ACCOUNT_ATTEMPTS = { limit: 30, windowMs: 15 * 60_000 };

/** The same whether or not the email has an account. */
export const ACCOUNT_ATTEMPTS_MESSAGE =
  'Houve muitas tentativas de entrar com este email. Espere 15 minutos e tente de novo. Você também pode tocar em "Esqueci minha senha".';

// How many emails and known networks are kept, so memory has an end.
const MAX_ENTRIES = 200_000;

type Count = { tries: number; endsAt: number };

/**
 * Counts refused logins per email over all addresses, on top of the limits
 * per address (LOGIN_RATE_LIMIT).
 *
 * Someone else's tries must not keep a student out, so a network where the
 * account already signed in, or from where its password was reset, is known
 * for that account: it neither counts nor is stopped here. Nothing is
 * permanent and nothing is saved: it is all in memory, as keyed hashes.
 */
@Injectable()
export class AccountAttempts {
  private readonly key = randomBytes(32);
  // Both in order of entry, so the oldest come first.
  private readonly counts = new Map<string, Count>();
  private readonly known = new Set<string>();

  /**
   * Runs a login. The try counts before the password is checked, so tries
   * sent together can't pass the limit, and only a refused one stays counted.
   */
  async login<T>(
    email: string,
    ip: string | undefined,
    signIn: () => Promise<T>,
  ): Promise<T> {
    if (this.known.has(this.networkKey(email, ip))) return signIn();

    const count = this.countOf(email);
    if (count.tries >= ACCOUNT_ATTEMPTS.limit) {
      throw new HttpException(
        ACCOUNT_ATTEMPTS_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    count.tries++;
    try {
      const result = await signIn();
      count.tries--;
      this.trust(email, ip);
      return result;
    } catch (err) {
      // A failure of the server is not a refused login.
      if (!(err instanceof HttpException) || err.getStatus() >= 500) {
        count.tries--;
      }
      throw err;
    }
  }

  /** The account's owner was here: a login, or a reset link from the email. */
  trust(email: string, ip: string | undefined): void {
    const key = this.networkKey(email, ip);
    this.known.delete(key);
    this.known.add(key);
    if (this.known.size > MAX_ENTRIES) {
      this.known.delete(this.known.values().next().value);
    }
  }

  private countOf(email: string): Count {
    const now = Date.now();
    for (const [key, { endsAt }] of this.counts) {
      if (endsAt > now && this.counts.size < MAX_ENTRIES) break;
      this.counts.delete(key);
    }
    const key = this.hash(named(email));
    let count = this.counts.get(key);
    if (!count) {
      count = { tries: 0, endsAt: now + ACCOUNT_ATTEMPTS.windowMs };
      this.counts.set(key, count);
    }
    return count;
  }

  private networkKey(email: string, ip: string | undefined): string {
    return this.hash(`${clientNetwork(ip)}|${named(email)}`);
  }

  private hash(text: string): string {
    return createHmac('sha256', this.key).update(text).digest('base64');
  }
}

const named = (email: string) => email.trim().toLowerCase();

@Module({ providers: [AccountAttempts], exports: [AccountAttempts] })
export class AccountAttemptsModule {}
