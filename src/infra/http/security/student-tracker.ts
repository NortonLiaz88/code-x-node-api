import { JwtService } from '@nestjs/jwt';
import { accessTokenSecret } from 'src/infra/cryptography/token-type';

const jwt = new JwtService();

type LimitedRequest = { headers?: { authorization?: string }; ip?: string };

// The user id of a request whose token the API signed as an access token.
const studentOf = (req: LimitedRequest): number | string | null => {
  const [scheme, token] = req.headers?.authorization?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const claims = jwt.verify(token, { secret: accessTokenSecret() });
    return claims?.payload?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * Who a rate limit counts for: the signed-in student, so the students of a
 * classroom behind one address each get their own count. A request without
 * a valid token is counted by its address, as on every other route.
 */
export const studentTracker = (req: LimitedRequest): string => {
  const student = studentOf(req);
  return student === null ? `${req.ip}` : `student:${student}`;
};

/** One count for every route that sends the tutor a question. */
export const tutorQuestionKey = (
  _context: unknown,
  tracker: string,
  throttler: string,
): string => `tutor-question:${throttler}:${tracker}`;
