-- Where a lesson comes in its course's path. The lesson sync fills it from the
-- lesson document; lessons without one keep today's order (by id), after the
-- ones that have it. An older API version never reads or writes the column.
-- AlterTable
ALTER TABLE "Activity" ADD COLUMN "position" INTEGER;

-- One active course per student. Nothing in the API ever made a second active
-- enrolment, but nothing stopped it either (seeds, changes by hand). The API
-- has always used the oldest active one for the path and for answers, so that
-- one stays active. The others are kept, with their answers, as enrolments
-- the student can come back to.
UPDATE "UserCourse" AS "extra"
SET "active" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "extra"."active"
  AND EXISTS (
    SELECT 1 FROM "UserCourse" AS "older"
    WHERE "older"."userId" = "extra"."userId"
      AND "older"."active"
      AND "older"."id" < "extra"."id"
  );

-- Sign-up enrolled every student in course 1, whatever language and level
-- they chose. A student who has not answered or seen the answer of any lesson
-- moves to the course of their profile's language and level (the level as
-- courseLevelFor gives it: MIDDLE is intermediate, PROFICIENT is advanced,
-- everything else beginner). Left as they are:
--   students with any saved answer, so no path changes under someone who
--   started it (they can change course in the app);
--   students whose course doesn't exist in this database, or who have no
--   profile or no active enrolment;
--   students already in the right course.
-- The course is found by language and level, never by id; of two courses for
-- the same pair, the oldest is used, as the API does. On an empty database
-- every statement here changes nothing.
UPDATE "UserCourse" AS "enrolment"
SET "courseId" = "chosen"."id",
    "courseLevel" = "chosen"."level",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Profile" AS "profile"
JOIN LATERAL (
  SELECT "Course"."id", "Course"."level"
  FROM "Course"
  WHERE "Course"."language" = "profile"."activeProgrammingLanguage"
    AND "Course"."level" = (
      CASE "profile"."knowledgeLevel"
        WHEN 'MIDDLE' THEN 'intermediate'
        WHEN 'PROFICIENT' THEN 'advanced'
        ELSE 'beginner'
      END
    )::"CourseLevel"
  ORDER BY "Course"."id"
  LIMIT 1
) AS "chosen" ON true
WHERE "profile"."userId" = "enrolment"."userId"
  AND "enrolment"."active"
  AND "enrolment"."courseId" <> "chosen"."id"
  AND NOT EXISTS (
    SELECT 1
    FROM "UserActivity"
    JOIN "UserCourse" AS "own" ON "own"."id" = "UserActivity"."userCourseId"
    WHERE "own"."userId" = "enrolment"."userId"
  );

-- From here on the database refuses a second active enrolment. An older API
-- version only creates one enrolment, at sign-up, so it is not affected.
-- Prisma's schema can't describe a partial index: it lives only here.
-- CreateIndex
CREATE UNIQUE INDEX "UserCourse_one_active_per_user" ON "UserCourse"("userId") WHERE "active";
