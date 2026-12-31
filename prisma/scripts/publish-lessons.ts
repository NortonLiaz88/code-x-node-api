// Puts the courses and the lessons of prisma/seed/lesson-templates.ts where
// the API reads them. The production API runs it on every start, after the
// migrations (docker-compose.prod.yml), so an update also publishes what
// changed; `yarn seed` uses it too. It creates no users and no store items,
// and is safe to run again.
//   PUBLISH_LESSONS=official  only official lessons (the default)
//   PUBLISH_LESSONS=drafts    every lesson that isn't withdrawn (closed test)
// Compiled by `yarn build` to dist/publish, because the production image
// runs JavaScript only.
import { PrismaClient } from '@prisma/client';
import mongoose from 'mongoose';
import {
  PublishMode,
  ensureCourses,
  publishLessons,
  publishModeOf,
} from '../../src/lessons/publish-lessons';
import { lessonTemplates } from '../seed/lesson-templates';

/** Writes the lessons to MongoDB, one collection per language, in "db". */
export async function publishLessonsToMongo(
  prisma: PrismaClient,
  mode: PublishMode,
) {
  if (!process.env.MONGO_URL) {
    throw new Error('MONGO_URL is not set');
  }
  const connection = await mongoose
    .createConnection(process.env.MONGO_URL, { dbName: 'db' })
    .asPromise();
  try {
    return await publishLessons(
      prisma,
      (name) => connection.collection(name),
      lessonTemplates,
      mode,
    );
  } finally {
    await connection.close();
  }
}

async function main() {
  // Before anything is written: a value that isn't known stops the start.
  const mode = publishModeOf(process.env.PUBLISH_LESSONS);
  const prisma = new PrismaClient();
  try {
    const courses = await ensureCourses(prisma);
    const { published, added, updated, withdrawn } =
      await publishLessonsToMongo(prisma, mode);
    console.log(
      `Lessons published (${mode}): ${published} in the path, ${added} new, ${updated} changed, ${withdrawn} taken out. Courses created: ${courses}.`,
    );
  } catch (error) {
    // The API still starts, with the courses and lessons it already had.
    console.error(`Lessons not published: ${error}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
