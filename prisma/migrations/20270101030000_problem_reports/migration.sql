-- "Relatar um problema": what a student tells whoever runs CodeX about the
-- app or a lesson. A new table only, so an older API version is not touched.
-- It goes with the account (ON DELETE CASCADE).
-- CreateTable
CREATE TABLE "ProblemReport" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "text" TEXT,
    "screen" VARCHAR(32) NOT NULL,
    "lessonReferenceId" VARCHAR(24),
    "lessonRecordId" VARCHAR(64),
    "lessonVersion" INTEGER,
    "appVersion" VARCHAR(32),
    "androidVersion" VARCHAR(32),
    "deviceModel" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ProblemReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProblemReport_userId_createdAt_idx" ON "ProblemReport"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ProblemReport_resolvedAt_id_idx" ON "ProblemReport"("resolvedAt", "id");

-- AddForeignKey
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The text is at most 1000 characters, also for a row written past the API.
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_text_length" CHECK (char_length("text") <= 1000);
