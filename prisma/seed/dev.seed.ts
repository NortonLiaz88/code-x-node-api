// Idempotent seed for local development: courses, store items, a demo
// student and admin, and the lessons, drafts included, in MongoDB.
// Runs with `yarn seed` (also `npx prisma db seed`); safe to run again.
// It refuses to run on a server (NODE_ENV=production), because the demo users
// have a public password. A server gets
// its courses and lessons from prisma/scripts/publish-lessons.ts.
import {
  CourseLevel,
  DayOfWeek,
  Destination,
  Interest,
  Language,
  PrismaClient,
  Role,
  TimeSlot,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { storeItems } from './store.seed';
import { ensureCourses } from '../../src/lessons/publish-lessons';
import { publishLessonsToMongo } from '../scripts/publish-lessons';

const prisma = new PrismaClient();

async function seedStore() {
  for (const item of storeItems) {
    const exists = await prisma.storeItem.findFirst({
      where: { name: item.name },
    });
    if (!exists) {
      await prisma.storeItem.create({ data: item });
    }
  }
}

async function seedUser(email: string, username: string, role: Role) {
  const password = process.env.SEED_PASSWORD || 'codex123';
  const course = await prisma.course.findFirst({
    where: { language: Language.Python, level: CourseLevel.beginner },
  });

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) {
    return;
  }

  await prisma.user.create({
    data: {
      email,
      username,
      role,
      password: await bcrypt.hash(password, 10),
      schedule: {
        create: {
          name: 'Estudar Python',
          icon: '🚀',
          color: '#4F46E5',
          goalCount: 3,
          goalFrequency: 1,
          days: [DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY],
          timeSlot: TimeSlot.MORNING,
          remind: true,
        },
      },
      profile: {
        create: {
          activeProgrammingLanguage: Language.Python,
          interests: [Interest.ALGORITHMS],
          destination: Destination.ACADEMIC,
          Progress: {
            create: {
              consecutiveDays: 0,
              exercises: 0,
              chat: 0,
              accumulatedDiamonds: 0,
              accumulatedExpirience: 0,
              done: 0,
              accumulatedTime: 0,
            },
          },
        },
      },
      userCourse: {
        create: {
          courseId: course.id,
          experience: 0,
          active: true,
          courseLevel: CourseLevel.beginner,
        },
      },
      userPreference: { create: {} },
    },
  });
}

// The same way a server gets its lessons, with the drafts: there is nothing
// else to play yet. Lessons seeded before are found again and brought up to
// date, never written twice.
async function seedLessonTemplates() {
  if (!process.env.MONGO_URL) {
    console.warn('MONGO_URL not set, skipping lesson templates');
    return;
  }
  await publishLessonsToMongo(prisma, 'drafts');
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'The seed creates demo users with a public password, so it never runs in production.',
    );
  }
  await ensureCourses(prisma);
  await seedStore();
  await seedUser('student@codex.local', 'student', Role.STUDENT);
  await seedUser('admin@codex.local', 'admin', Role.ADMIN);
  await seedLessonTemplates();
  console.log('Seed done. Log in as student@codex.local or admin@codex.local');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
