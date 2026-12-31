import { Role } from '@prisma/client';

/** What refreshing a session needs to know about the account. */
export interface SessionAccount {
  id: number;
  role: Role;
  profile: { id: number } | null;
  tokenVersion: number;
  keptSessionId: string | null;
  createdAt: Date;
}

export interface GetSessionAccountRepository {
  getSessionAccount(id: number): Promise<SessionAccount | null>;
}
