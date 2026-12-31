import { PrismaClientService } from '../orm/prisma/prisma-client.service';

export type TutorOutcome =
  | 'answered'
  | 'unreachable'
  | 'timeout'
  | 'failed'
  | 'left';

/** The outcome of a question the tutor is still answering. */
export const ASKING = 'asking';

// A question that never reached the tutor isn't one of the day's questions.
const NOT_COUNTED: TutorOutcome[] = ['unreachable'];

/** A question about to be asked, and the day's limit it has to fit in. */
export interface TutorQuestion {
  profileId: number;
  chatId: number;
  streamed: boolean;
  /** Questions a student can ask in a day; 0 for no limit. */
  dailyLimit: number;
  /** When the student's day began. */
  since: Date;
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
   * Saves the question as being asked and returns its id, or null when the
   * student already asked the day's limit. The student's questions are
   * counted and this one saved while their profile row is locked, so of two
   * questions sent together at the limit only one passes, on any number of
   * servers.
   */
  async begin(question: TutorQuestion): Promise<number | null> {
    const { profileId, chatId, streamed, dailyLimit, since } = question;
    return this.ormService.$transaction(async (tx) => {
      if (dailyLimit > 0) {
        await tx.$queryRaw`SELECT "id" FROM "Profile" WHERE "id" = ${profileId} FOR NO KEY UPDATE`;
        const asked = await tx.tutorMetric.count({
          where: {
            chat: { profileId },
            createdAt: { gte: since },
            outcome: { notIn: NOT_COUNTED },
          },
        });
        if (asked >= dailyLimit) return null;
      }
      const row = await tx.tutorMetric.create({
        data: { chatId, outcome: ASKING, latencyMs: 0, streamed },
        select: { id: true },
      });
      return row.id;
    });
  }

  /** Writes how the question ended. */
  async finish(id: number, metric: TutorMetricInput): Promise<void> {
    await this.ormService.tutorMetric.update({ where: { id }, data: metric });
  }

  /** Forgets a question that turned out not to need the tutor. */
  async discard(id: number): Promise<void> {
    await this.ormService.tutorMetric.deleteMany({
      where: { id, outcome: ASKING },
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
