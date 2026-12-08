-- CreateTable
CREATE TABLE "TutorReport" (
    "id" SERIAL NOT NULL,
    "chatId" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "question" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TutorReport_createdAt_idx" ON "TutorReport"("createdAt");

-- CreateIndex
CREATE INDEX "TutorReport_chatId_idx" ON "TutorReport"("chatId");

-- AddForeignKey
ALTER TABLE "TutorReport" ADD CONSTRAINT "TutorReport_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
