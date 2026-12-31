-- A lesson that is read, not answered: it explains something before the
-- lessons that use it. Nothing here uses the new value: PostgreSQL only lets
-- it be used after this migration's transaction ends. The lesson sync creates
-- the first rows with it, at the API's next start.
-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'explanation';
