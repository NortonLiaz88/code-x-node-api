-- CreateTable
CREATE TABLE "StudyDay" (
    "id" SERIAL NOT NULL,
    "profileId" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudyDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudyDay_profileId_day_key" ON "StudyDay"("profileId", "day");

-- AddForeignKey
ALTER TABLE "StudyDay" ADD CONSTRAINT "StudyDay_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Accounts created through the app never got a Progress row, which broke the
-- Account screen. They get one that starts at zero. Rows that already exist
-- are not touched.
INSERT INTO "Progress" ("profileId", "consecutiveDays", "exercises", "chat", "accumulatedDiamonds", "accumulatedExpirience", "done", "accumulatedTime")
SELECT "id", 0, 0, 0, 0, 0, 0, 0 FROM "Profile"
ON CONFLICT ("profileId") DO NOTHING;

-- The days each student already studied, as the calendar counted them (an
-- answer to a lesson, or a conversation with the tutor), now as dates in
-- America/Sao_Paulo. The timestamps are stored in UTC.
INSERT INTO "StudyDay" ("profileId", "day")
SELECT "Profile"."id", ("UserActivity"."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date
FROM "UserActivity"
JOIN "UserCourse" ON "UserCourse"."id" = "UserActivity"."userCourseId"
JOIN "Profile" ON "Profile"."userId" = "UserCourse"."userId"
UNION
SELECT "profileId", ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date
FROM "Chat"
WHERE "profileId" IS NOT NULL
UNION
SELECT "profileId", ("lastMessageAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date
FROM "Chat"
WHERE "profileId" IS NOT NULL AND "lastMessageAt" IS NOT NULL
ON CONFLICT ("profileId", "day") DO NOTHING;

-- Diamonds: no balance changes here.
--   "Progress"."accumulatedDiamonds" is the one balance from now on. It is
--   what the app has always shown and where rewards have always gone, and
--   every existing value is kept as it is.
--   "User"."diamonds" was never updated by the API (0 unless set by hand or
--   by an old seed). It is kept as it is, not added to the balance, and no
--   longer read; the column stays because an older API version selects it.
-- To see the accounts where the unused number is not zero:
--   SELECT "id", "diamonds" FROM "User" WHERE "diamonds" <> 0;
