import {
  Course,
  CourseLevel,
  Language,
  Prisma,
  PrismaClient,
} from '@prisma/client';

type Db = Prisma.TransactionClient;

/** How the seed names a course: "Python - Beginner". */
export const courseName = (language: Language, level: CourseLevel) =>
  `${language} - ${level.charAt(0).toUpperCase()}${level.slice(1)}`;

/**
 * The course of a language and level. Nothing in the database keeps a pair
 * from having two rows (a seed run twice), so everyone reads the oldest one.
 */
export const findCourse = async (
  db: Db,
  language: Language,
  level: CourseLevel,
): Promise<Course | null> =>
  await db.course.findFirst({
    where: { language, level },
    orderBy: { id: 'asc' },
  });

/**
 * The course of a language and level, created when the database has none (a
 * seed that didn't finish). Two requests that miss it together wait for each
 * other, so the pair still gets one row.
 */
export const findOrCreateCourse = async (
  prisma: PrismaClient,
  language: Language,
  level: CourseLevel,
): Promise<Course> => {
  const course = await findCourse(prisma, language, level);
  if (course) {
    return course;
  }
  return await prisma.$transaction(async (tx: Db) => {
    // Any fixed number: it only has to be the same for everyone who creates
    // a course. $executeRaw, because the function returns nothing to read.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(650003)`;
    return (
      (await findCourse(tx, language, level)) ??
      (await tx.course.create({
        data: { name: courseName(language, level), language, level },
      }))
    );
  });
};
