import { asDate, studyDayOf } from 'src/progress/study-day';
import { PrismaClientService } from '../orm/prisma/prisma-client.service';

export type TutorOutcome =
  | 'answered'
  | 'unreachable'
  | 'timeout'
  | 'failed'
  | 'left';

/** The outcome of a question the tutor is still answering. */
export const ASKING = 'asking';

// The day's questions are the ones the tutor worked on: answered, being
// answered, or left by the student in the middle of the answer. One the tutor
// failed to answer is not among them, so trying it again costs the student
// nothing.
const WORKED_ON: TutorOutcome[] = ['answered', 'left'];
const COUNTED: string[] = [...WORKED_ON, ASKING];

// A question that failed may have cost as much as one that was answered, so
// all of them together have an end too: this many times the day's limit. One
// that never reached the tutor cost nothing.
const NEVER_ASKED: TutorOutcome = 'unreachable';
const WITH_FAILURES = 2;

/**
 * Questions of one student the tutor works on at the same time. The app sends
 * one at a time; the others leave room for a second device.
 */
export const QUESTIONS_AT_ONCE = 3;

// A restart of the API in the middle of an answer leaves its row as being
// asked, so one older than this is no longer seen as in progress.
const IN_PROGRESS_MS = 3 * 60 * 1000;

/** A question about to be asked, and the day's limit it has to fit in. */
export interface TutorQuestion {
  profileId: number;
  chatId: number;
  streamed: boolean;
  /** Questions a student can ask in a day; 0 for no limit. */
  dailyLimit: number;
  /** Questions everyone together can ask in a day; 0 for no limit. */
  totalLimit: number;
  /** When the student's day began. */
  since: Date;
}

/**
 * Why a question was not let through: the student asked the day's limit, has
 * too many being answered, or everyone together asked the day's total.
 */
export type TutorRefusal = 'day' | 'at-once' | 'total';

/** A question that was let through. */
export interface BegunQuestion {
  id: number;
  /** Questions the student has left today after this one; null with no limit. */
  left: number | null;
}

/** How a question ended. */
export interface TutorMetricInput {
  outcome: TutorOutcome;
  latencyMs: number;
  firstTextMs?: number | null;
  replyChars?: number;
  provider?: string | null;
  model?: string | null;
}

export interface TutorMetricRow {
  chatId: number;
  outcome: string;
  latencyMs: number;
  firstTextMs: number | null;
  replyChars: number;
  provider: string | null;
  model: string | null;
  streamed: boolean;
}

/** A conversation started in the period, with every question asked in it. */
export interface NewConversation {
  id: number;
  outcomes: string[];
}

export class TutorMetricsRepository {
  constructor(private readonly ormService: PrismaClientService) {}

  /**
   * Saves the question as being asked and returns its id and how many the
   * student has left, or why it can't be asked.
   * The student's questions are counted and this one saved while their
   * profile row is locked, so of two questions sent together at the limit
   * only one passes, on any number of servers. The day's total is added last,
   * so a question refused for another reason is not in it.
   */
  async begin(question: TutorQuestion): Promise<BegunQuestion | TutorRefusal> {
    const { profileId, chatId, streamed, dailyLimit, totalLimit, since } =
      question;
    return this.ormService.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Profile" WHERE "id" = ${profileId} FOR NO KEY UPDATE`;
      let left: number | null = null;
      if (dailyLimit > 0) {
        const today = { chat: { profileId }, createdAt: { gte: since } };
        const asked = await tx.tutorMetric.count({
          where: { ...today, outcome: { in: COUNTED } },
        });
        if (asked >= dailyLimit) return 'day';
        const tried = await tx.tutorMetric.count({
          where: { ...today, outcome: { not: NEVER_ASKED } },
        });
        if (tried >= dailyLimit * WITH_FAILURES) return 'day';
        left = dailyLimit - asked - 1;
      }

      const inProgress = await tx.tutorMetric.count({
        where: {
          chat: { profileId },
          outcome: ASKING,
          createdAt: { gte: new Date(Date.now() - IN_PROGRESS_MS) },
        },
      });
      if (inProgress >= QUESTIONS_AT_ONCE) return 'at-once';

      if (totalLimit > 0) {
        const added = await tx.$executeRaw`
          INSERT INTO "TutorDay" ("day", "questions")
          VALUES (${studyDayOf(since)}::date, 1)
          ON CONFLICT ("day") DO UPDATE
          SET "questions" = "TutorDay"."questions" + 1
          WHERE "TutorDay"."questions" < ${totalLimit}`;
        if (added === 0) return 'total';
      }

      const row = await tx.tutorMetric.create({
        data: { chatId, outcome: ASKING, latencyMs: 0, streamed },
        select: { id: true },
      });
      return { id: row.id, left };
    });
  }

  /** Writes how the question ended. */
  async finish(id: number, metric: TutorMetricInput): Promise<void> {
    const { createdAt } = await this.ormService.tutorMetric.update({
      where: { id },
      data: metric,
      select: { createdAt: true },
    });
    if (metric.outcome === NEVER_ASKED) await this.takeOffTotal(createdAt);
  }

  /** Forgets a question that turned out not to need the tutor. */
  async discard(id: number): Promise<void> {
    const { count } = await this.ormService.tutorMetric.deleteMany({
      where: { id, outcome: ASKING },
    });
    if (count > 0) await this.takeOffTotal(new Date());
  }

  // A question that never reached the tutor is not one of the day's total.
  private async takeOffTotal(asked: Date): Promise<void> {
    await this.ormService.tutorDay.updateMany({
      where: { day: asDate(studyDayOf(asked)), questions: { gt: 0 } },
      data: { questions: { decrement: 1 } },
    });
  }

  // A question still being asked (or cut by a restart) has no outcome to
  // report yet.
  async metricsBetween(from: Date, to: Date): Promise<TutorMetricRow[]> {
    return this.ormService.tutorMetric.findMany({
      where: { createdAt: { gte: from, lt: to }, outcome: { not: ASKING } },
      select: {
        chatId: true,
        outcome: true,
        latencyMs: true,
        firstTextMs: true,
        replyChars: true,
        provider: true,
        model: true,
        streamed: true,
      },
    });
  }

  async conversationsStartedBetween(
    from: Date,
    to: Date,
  ): Promise<NewConversation[]> {
    const chats = await this.ormService.chat.findMany({
      where: { createdAt: { gte: from, lt: to } },
      select: {
        id: true,
        tutorMetrics: {
          where: { outcome: { not: ASKING } },
          select: { outcome: true },
          orderBy: { id: 'asc' },
        },
      },
    });
    return chats.map((chat) => ({
      id: chat.id,
      outcomes: chat.tutorMetrics.map((metric) => metric.outcome),
    }));
  }
}
