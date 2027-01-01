-- How many questions the tutor got from everyone together in each study day,
-- for the day's total limit. A new table only, so an older API version is not
-- touched. It says nothing about who asked.
-- CreateTable
CREATE TABLE "TutorDay" (
    "day" DATE NOT NULL,
    "questions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TutorDay_pkey" PRIMARY KEY ("day")
);
