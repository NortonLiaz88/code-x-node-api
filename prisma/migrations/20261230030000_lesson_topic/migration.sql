-- What a lesson is about, such as "Control Structures". The path in the app
-- groups the lessons by it. The lesson sync fills it from the lesson document,
-- also for lessons already here, at the API's next start. An older API version
-- never reads or writes the column.
-- AlterTable
ALTER TABLE "Activity" ADD COLUMN "topic" TEXT;
