-- Changing the account's email needs a code sent to the current email.
-- "EmailChange" is one request: the new email, a keyed hash of the code,
-- when it stops working and how many times it was tried. "EmailCodeSent"
-- counts the codes sent to one mailbox by a keyed hash of its address, with
-- no account, so the limit holds when an account is deleted and made again.
-- The API deletes the rows of both a day after they were made.
--
-- Two new tables and nothing else: no existing row is rewritten, and an
-- older API version never reads or writes them.
-- CreateTable
CREATE TABLE "EmailChange" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "newEmail" VARCHAR(320) NOT NULL,
    "codeHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailCodeSent" (
    "id" SERIAL NOT NULL,
    "addressHash" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailCodeSent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailChange_userId_createdAt_idx" ON "EmailChange"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "EmailChange_createdAt_idx" ON "EmailChange"("createdAt");

-- CreateIndex
CREATE INDEX "EmailCodeSent_addressHash_createdAt_idx" ON "EmailCodeSent"("addressHash", "createdAt");

-- CreateIndex
CREATE INDEX "EmailCodeSent_createdAt_idx" ON "EmailCodeSent"("createdAt");

-- AddForeignKey
ALTER TABLE "EmailChange" ADD CONSTRAINT "EmailChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One code can work for an account at a time: the database itself refuses a
-- second request that is neither used nor ended. Prisma's schema can't
-- describe an index with a condition.
CREATE UNIQUE INDEX "EmailChange_one_live_per_user" ON "EmailChange"("userId") WHERE "usedAt" IS NULL AND "endedAt" IS NULL;

-- A code is tried 5 times at most, whatever the API does.
ALTER TABLE "EmailChange" ADD CONSTRAINT "EmailChange_attempts_limit"
CHECK ("attempts" BETWEEN 0 AND 5);
