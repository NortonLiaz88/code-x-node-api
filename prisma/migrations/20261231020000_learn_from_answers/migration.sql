-- What a teacher learns from answers: for each answer, which option it was
-- ("choice"), which try at that version of the lesson ("attempt"), and the
-- lesson's record id and version at that moment. A shown answer keeps the
-- record id and version only. The text of an answer is never saved.
--
-- Every row saved so far, and every one an older API version saves while
-- this one is deploying, has the four columns empty: nothing is rewritten,
-- and such rows stay out of the totals. Adding them rewrites no row.
-- AlterTable
ALTER TABLE "UserActivity" ADD COLUMN "choice" VARCHAR(8),
ADD COLUMN "attempt" INTEGER,
ADD COLUMN "recordId" VARCHAR(64),
ADD COLUMN "recordVersion" INTEGER;

-- "choice" is an option's letter, the position of the first line out of
-- place, 'right' for a right order of the lines, or 'other': the database
-- itself refuses anything else, such as what a student typed. Prisma's
-- schema can't describe a check.
ALTER TABLE "UserActivity" ADD CONSTRAINT "UserActivity_choice_is_a_key"
CHECK ("choice" ~ '^([a-z]|[1-9][0-9]?|other|right)$');

-- Every answer counts the student's earlier tries at the lesson, and already
-- looked for their earlier answers to it.
-- CreateIndex
CREATE INDEX "UserActivity_userCourseId_activityId_idx" ON "UserActivity"("userCourseId", "activityId");
