// A small in-memory stand-in for Prisma, for the progress and answer tests.
// Every call gives way to the others first, as a real query would, so two
// requests started together really interleave. Rollback is not simulated.
const giveWay = () => Promise.resolve();

const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();

// The filters the answer queries use: equal fields, "id greater than" and OR.
// The student is always the same one, so the enrolment filter is not read.
const matches =
  ({ userCourse: _own, OR, id, ...fields }: any) =>
  (row: any): boolean =>
    Object.entries(fields).every(
      ([field, value]) => (row[field] ?? false) === value,
    ) &&
    (id === undefined || row.id > id.gt) &&
    (OR === undefined || OR.some((either: any) => matches(either)(row)));

export const PROFILE_ID = 4;
export const USER_ID = 7;
export const ENROLMENT_ID = 51;

export const makeFakeDb = ({
  enrolment = { id: ENROLMENT_ID } as { id: number } | null,
  progress = null as Record<string, number> | null,
  // false leaves the row lock out, to show what it is there for.
  locks = true,
} = {}) => {
  const answers: any[] = [];
  const studyDays: { profileId: number; day: Date }[] = [];
  const conversations: { profileId: number; lastMessageAt: Date | null }[] = [];
  const progressRows: any[] = progress
    ? [{ id: 1, profileId: PROFILE_ID, ...progress }]
    : [];
  const statements: string[] = [];

  const models = {
    profile: {
      findUnique: async ({ where }) => {
        await giveWay();
        return where.userId === USER_ID ? { id: PROFILE_ID } : null;
      },
    },
    userCourse: {
      findFirst: async () => {
        await giveWay();
        return enrolment;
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
    studyDays,
    conversations,
    progressRows,
    statements,
  };
};
