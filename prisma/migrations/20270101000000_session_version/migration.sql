-- Sessions end when the password changes. "tokenVersion" goes up by one on
-- every password change, and a refresh token is accepted only with the
-- number it was issued with. Every account starts at 0, which is also what a
-- token issued before this migration counts as: nobody is signed out by it.
-- "keptSessionId" is the session that changed the password in the app, so
-- that one stays signed in. An older API version never reads or writes
-- either column.
-- AlterTable
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "keptSessionId" TEXT;
