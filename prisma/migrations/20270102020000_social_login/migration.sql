-- Signing in with Google, GitHub or Facebook. "SocialLogin" is an account of
-- one of them that opens a student's account. "SocialAttempt" is one trip to
-- a provider and back; the API deletes it within two hours.
--
-- Two new tables and nothing else: no existing row is rewritten, and an
-- older API version never reads or writes them.
-- CreateEnum
CREATE TYPE "SocialProvider" AS ENUM ('google', 'github', 'facebook');

-- CreateTable
CREATE TABLE "SocialLogin" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "provider" "SocialProvider" NOT NULL,
    "providerUserId" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialLogin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialAttempt" (
    "id" SERIAL NOT NULL,
    "provider" "SocialProvider" NOT NULL,
    "stateHash" VARCHAR(64) NOT NULL,
    "secretHash" VARCHAR(64) NOT NULL,
    "codeHash" VARCHAR(64),
    "providerUserId" VARCHAR(255),
    "email" VARCHAR(320),
    "finishedAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SocialLogin_provider_providerUserId_key" ON "SocialLogin"("provider", "providerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialLogin_userId_provider_key" ON "SocialLogin"("userId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAttempt_stateHash_key" ON "SocialAttempt"("stateHash");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAttempt_secretHash_key" ON "SocialAttempt"("secretHash");

-- CreateIndex
CREATE UNIQUE INDEX "SocialAttempt_codeHash_key" ON "SocialAttempt"("codeHash");

-- CreateIndex
CREATE INDEX "SocialAttempt_expiresAt_idx" ON "SocialAttempt"("expiresAt");

-- AddForeignKey
ALTER TABLE "SocialLogin" ADD CONSTRAINT "SocialLogin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

