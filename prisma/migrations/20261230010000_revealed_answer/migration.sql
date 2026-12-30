-- A lesson's answer shown to the student ("Ver a resposta certa") is saved as
-- a UserActivity row with "revealed" true and "correct" false. Every answer
-- saved so far, and every one an older API version saves while this one is
-- deploying, is a real answer: the default covers both, so nothing is
-- rewritten and no balance changes.
-- AlterTable
ALTER TABLE "UserActivity" ADD COLUMN "revealed" BOOLEAN NOT NULL DEFAULT false;
