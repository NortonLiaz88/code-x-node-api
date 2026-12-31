// A small in-memory stand-in for Prisma, for the progress and answer tests.
// Every call gives way to the others first, as a real query would, so two
// requests started together really interleave. Rollback is not simulated.
const giveWay = () => Promise.resolve();

const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();

// The filters the answer queries use: equal fields, "id greater than", OR
// and the kind of the lesson ("explanation", or not).
// The student is always the same one, so the enrolment filter is not read.
const matchesWith = (explanations: number[]) => {
  const ofKind = ({ type }: any, row: any) =>
    type.not
      ? !explanations.includes(row.activityId)
      : explanations.includes(row.activityId);
  const matches =
    ({ userCourse: _own, OR, id, activity, ...fields }: any) =>
    (row: any): boolean =>
      Object.entries(fields).every(
        // A missing field is false, and is null when null is asked for.
        ([field, value]) =>
          value === null ? row[field] == null : (row[field] ?? false) === value,
      ) &&
      (id === undefined || row.id > id.gt) &&
      (activity === undefined || ofKind(activity, row)) &&
      (OR === undefined || OR.some((either: any) => matches(either)(row)));
  return matches;
};

export const PROFILE_ID = 4;
export const USER_ID = 7;
export const ENROLMENT_ID = 51;
export const COURSE_ID = 1;

type Enrolment = { id: number; courseId: number; active: boolean };
type FakeCourse = { id: number; language: string; level: string };

const bothOrders = (orderBy: any): Record<string, string> =>
  Object.assign({}, ...[orderBy ?? {}].flat());

// Active first when asked ("active: desc"), then the oldest.
const inOrder = (rows: Enrolment[], orderBy: any) => {
  const activeFirst = bothOrders(orderBy).active === 'desc';
  return [...rows].sort(
    (a, b) =>
      (activeFirst ? Number(b.active) - Number(a.active) : 0) || a.id - b.id,
  );
};

export const makeFakeDb = ({
  enrolment = { id: ENROLMENT_ID } as { id: number } | null,
  // The courses that exist, for the tests that change course.
  courses = [] as FakeCourse[],
  progress = null as Record<string, number> | null,
  // false leaves the row lock out, to show what it is there for.
  locks = true,
} = {}) => {
  const answers: any[] = [];
  // The ids of the lessons that are explanations.
  const explanations: number[] = [];
  const matches = matchesWith(explanations);
  const studyDays: { profileId: number; day: Date }[] = [];
  const conversations: { profileId: number; lastMessageAt: Date | null }[] = [];
  const progressRows: any[] = progress
    ? [{ id: 1, profileId: PROFILE_ID, ...progress }]
    : [];
  const statements: string[] = [];
  const enrolments: Enrolment[] = enrolment
    ? [{ courseId: COURSE_ID, active: true, ...enrolment }]
    : [];
  const profile = {
    id: PROFILE_ID,
    programmingLanguages: ['Python'],
    activeProgrammingLanguage: 'Python',
  };
  const activeOnes = () => enrolments.filter((e) => e.active);

  const models = {
    profile: {
      findUnique: async ({ where }) => {
        await giveWay();
        return where.userId === USER_ID ? { ...profile } : null;
      },
      update: async ({ data }) => {
        await giveWay();
        Object.assign(profile, data);
      },
    },
    course: {
      findFirst: async ({ where }) => {
        await giveWay();
        return (
          courses.find(
            (c) => c.language === where.language && c.level === where.level,
          ) ?? null
        );
      },
      findUnique: async ({ where }) => {
        await giveWay();
        const course = courses.find((c) => c.id === where.id);
        return course ? { ...course, activties: [] } : null;
      },
    },
    userCourse: {
      findFirst: async ({ where, orderBy }) => {
        await giveWay();
        const found = enrolments.filter(
          (e) =>
            (where.courseId === undefined || e.courseId === where.courseId) &&
            (where.active === undefined || e.active === where.active),
        );
        return inOrder(found, orderBy)[0] ?? null;
      },
      updateMany: async ({ where, data }) => {
        await giveWay();
        for (const row of enrolments) {
          if (where.active === undefined || row.active === where.active) {
            Object.assign(row, data);
          }
        }
      },
      update: async ({ where, data }) => {
        await giveWay();
        Object.assign(
          enrolments.find((e) => e.id === where.id),
          data,
        );
        // The partial unique index of the migration course_by_choice.
        if (activeOnes().length > 1) {
          throw new Error('Unique constraint failed');
        }
      },
      create: async ({ data }) => {
        await giveWay();
        if (data.active && activeOnes().length) {
          throw new Error('Unique constraint failed');
        }
        const id = Math.max(ENROLMENT_ID, ...enrolments.map((e) => e.id)) + 1;
        enrolments.push({ id, ...data });
      },
    },
    userActivity: {
      findFirst: async ({ where, orderBy }) => {
        await giveWay();
        const found = answers.filter(matches(where));
        return (orderBy?.id === 'desc' ? found.pop() : found[0]) ?? null;
      },
      create: async ({ data }) => {
        await giveWay();
        // "revealed" has a default in the database.
        const row = { id: answers.length + 1, revealed: false, ...data };
        answers.push(row);
        return row;
      },
      count: async ({ where }) => {
        await giveWay();
        return answers.filter(matches(where)).length;
      },
      findMany: async () => {
        await giveWay();
        return [...answers];
      },
    },
    progress: {
      findUnique: async ({ where }) => {
        await giveWay();
        const row = progressRows.find((p) => p.profileId === where.profileId);
        return row ? { ...row } : null;
      },
      createMany: async ({ data }) => {
        await giveWay();
        for (const row of data) {
          if (!progressRows.some((p) => p.profileId === row.profileId)) {
            progressRows.push({ id: progressRows.length + 1, ...row });
          }
        }
      },
      update: async ({ where, data }) => {
        await giveWay();
        const row = progressRows.find((p) => p.profileId === where.profileId);
        for (const [field, change] of Object.entries<any>(data)) {
          row[field] += change.increment;
        }
        return { ...row };
      },
    },
    studyDay: {
      createMany: async ({ data, skipDuplicates }) => {
        await giveWay();
        for (const row of data) {
          const known = studyDays.some(
            (d) => d.profileId === row.profileId && sameDay(d.day, row.day),
          );
          if (known && !skipDuplicates) {
            throw new Error('Unique constraint failed');
          }
          if (!known) {
            studyDays.push(row);
          }
        }
      },
      findMany: async ({ where }) => {
        await giveWay();
        return studyDays
          .filter(
            (d) =>
              (where.profileId === undefined ||
                d.profileId === where.profileId) &&
              (!where.day || (d.day >= where.day.gte && d.day < where.day.lt)),
          )
          .sort((a, b) => a.day.getTime() - b.day.getTime())
          .map(({ day }) => ({ day }));
      },
    },
    chat: {
      count: async ({ where }) => {
        await giveWay();
        return conversations.filter(
          (chat) =>
            chat.profileId === where.profileId && chat.lastMessageAt !== null,
        ).length;
      },
    },
  };

  // The row lock: whoever asks second waits until the first transaction ends.
  let lastHolder: Promise<void> = Promise.resolve();
  const $transaction = jest.fn(async (work: (tx: any) => Promise<unknown>) => {
    let release = () => {};
    const $queryRaw = async (sql: TemplateStringsArray) => {
      statements.push(sql.join('?'));
      if (!locks) {
        return;
      }
      const previous = lastHolder;
      lastHolder = new Promise<void>((resolve) => (release = resolve));
      await previous;
    };
    try {
      return await work({ ...models, $queryRaw });
    } finally {
      release();
    }
  });

  return {
    prisma: { ...models, $transaction } as any,
    answers,
    explanations,
    enrolments,
    profile,
    studyDays,
    conversations,
    progressRows,
    statements,
  };
};
