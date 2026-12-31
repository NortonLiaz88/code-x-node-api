-- A lesson that is withdrawn, or isn't official where only official lessons
-- are published, leaves the path without losing what students did in it:
-- "published" becomes false, and true again if it comes back. "status" is
-- what the app shows: a draft until the lesson is official. Lessons copied
-- so far are all drafts in the path, which the defaults say. Publishing and
-- the lesson sync fill both from the lesson document. An older API version
-- never reads or writes either column.
-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('draft', 'official');

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "status" "LessonStatus" NOT NULL DEFAULT 'draft';
