import { JwtService } from '@nestjs/jwt';
import { accessTokenSecret } from 'src/infra/cryptography/token-type';
import { clientNetwork } from './client-network';

const jwt = new JwtService();

type LimitedRequest = { headers?: { authorization?: string }; ip?: string };

// The user id of a request whose token the API signed as an access token.
const studentOf = (req: LimitedRequest): number | string | null => {
  const [scheme, token] = req.headers?.authorization?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token) return null;
  try {
    // The signature is checked, the date is not: a student whose token ran
    // out is still that student, and gets the 401 that makes the app renew it.
    const claims = jwt.verify(token, {
      secret: accessTokenSecret(),
      ignoreExpiration: true,
      // Longer than a login can go without being used. Without an end, an
      // old copy of a token would use up its student's requests for good.
      maxAge: '31d',
    });
    return claims?.payload?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * Who a rate limit counts for: the signed-in student, so the students of a
 * classroom behind one address each get their own count. A request without
 * token the API signed is counted by its address, apart from every student.
 */
export const studentTracker = (req: LimitedRequest): string => {
  const student = studentOf(req);
  return student === null ? clientNetwork(req.ip) : `student:${student}`;
};

/** One count for every route that sends the tutor a question. */
export const tutorQuestionKey = (
  _context: unknown,
  tracker: string,
  throttler: string,
): string => `tutor-question:${throttler}:${tracker}`;
