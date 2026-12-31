import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import {
  SessionClaims,
  SessionState,
  sessionEnded,
} from 'src/infra/cryptography/session';
import {
  SESSION_ENDED,
  SessionOverException,
} from 'src/main/dto/auth/session-over';

/** The verified access token, as @CurrentUser() hands it to a route. */
export type AccessClaims = SessionClaims & { payload: { id: number } };

/**
 * For the routes that change who owns the account or hand out its data: an
 * access token lives for an hour, so here the account is read again, and a
 * token from a session that is over answers 401 SESSION_ENDED, as a refresh
 * would.
 */
export const assertCurrentSession = async (
  prisma: PrismaClientService,
  token: AccessClaims,
): Promise<void> => {
  const account: SessionState | null = await prisma.user.findUnique({
    where: { id: token.payload.id },
    select: { tokenVersion: true, keptSessionId: true, createdAt: true },
  });
  if (!account || sessionEnded(account, token)) {
    throw new SessionOverException(SESSION_ENDED);
  }
};
