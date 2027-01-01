import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { DbStartSession } from 'src/data/usecases/chat/db-start-session';
import {
  Session,
  TUTOR_SESSIONS_CONNECTION,
} from 'src/infra/mongodb/chat/model';
import { RemoteSendMessage } from 'src/data/usecases/chat/http-send-mesage';
import { InjectModel } from '@nestjs/mongoose';
import {
  ChatReplyDto,
  ChatStreamEvent,
  MAX_QUICK_REPLIES,
  TutorPick,
  asScenario,
  asSubject,
} from 'src/main/dto/chat/chat-reply/chat-reply.dto';
import { ChatPostgresRepository } from 'src/infra/postgresql/chat.repository';
import {
  ChatConversationDto,
  ChatHistoryMessageDto,
} from 'src/main/dto/chat/history/chat-history.dto';
import {
  TutorUnavailableDto,
  TutorUnavailableException,
} from 'src/main/dto/chat/tutor-unavailable.dto';
import {
  TutorMetricInput,
  TutorMetricsRepository,
  TutorOutcome,
} from 'src/infra/postgresql/tutor-metrics.repository';
import { TutorAnswer } from 'src/domain/usecases/chat/send-message/send-message';
import { StoredChatReply } from 'src/infra/postgresql/chat.repository';
import { startOfStudyDay } from 'src/progress/study-day';
import {
  TutorLimitException,
  dailyQuestionLimit,
  questionsLeft,
  totalDailyQuestionLimit,
} from './tutor-limits';

const failureOf = (err: unknown): TutorOutcome =>
  err instanceof TutorUnavailableException
    ? (err.getResponse() as TutorUnavailableDto).reason
    : 'failed';

export const PREVIEW_MAX = 80;

/**
 * The line a conversation list shows: the student's first message on one
 * line, cut at PREVIEW_MAX characters with an ellipsis.
 */
export const previewOf = (content: unknown): string => {
  if (typeof content !== 'string') return '';
  const line = content.replace(/\s+/g, ' ').trim();
  return line.length > PREVIEW_MAX
    ? `${line.slice(0, PREVIEW_MAX - 1).trimEnd()}…`
    : line;
};

@Injectable()
export class ChatService {
  constructor(
    @InjectModel(Session.name, TUTOR_SESSIONS_CONNECTION)
    private sessionModel: Model<Session>,
    @Inject() private readonly dbStartSession: DbStartSession,
    @Inject() private readonly httpSendMessage: RemoteSendMessage,
    @Inject() private readonly chatRepository: ChatPostgresRepository,
    @Inject() private readonly tutorMetrics: TutorMetricsRepository,
    // Questions each student can ask in a day; 0 for no limit.
    private readonly dailyQuestions: number = dailyQuestionLimit(),
    // Questions everyone together can ask in a day; 0 for no limit.
    private readonly totalDailyQuestions: number = totalDailyQuestionLimit(),
  ) {}

  private readonly logger = new Logger(ChatService.name);

  async startSession(profileId: number): Promise<ChatModel> {
    const session = new this.sessionModel({ id: randomUUID() });
    await session.save();

    const chat = await this.dbStartSession.startSession(profileId, session.id);
    return chat;
  }

  async sendMessage(
    profileId: number,
    referenceId: string,
    message: string,
    clientMessageId?: string,
    pick: TutorPick = {},
  ): Promise<ChatReplyDto> {
    const chat = await this.getOwnChat(profileId, referenceId);
    const claim = await this.admit(profileId, chat, false, clientMessageId);
    if ('reply' in claim) return claim.reply;

    const started = Date.now();
    let answer: TutorAnswer;
    try {
      answer = await this.httpSendMessage.sendMessage(
        profileId,
        referenceId,
        message,
        pick,
      );
    } catch (err) {
      await this.release(claim.reservationId);
      await this.recordMetric(claim.questionId, {
        outcome: failureOf(err),
        latencyMs: Date.now() - started,
      });
      throw err;
    }
    await this.finish(chat, claim.reservationId, answer.reply);
    await this.recordMetric(claim.questionId, {
      outcome: 'answered',
      latencyMs: Date.now() - started,
      replyChars: answer.reply.answer.length,
      ...answer.meta,
    });
    return { ...answer.reply, ...questionsLeft(claim.left) };
  }

  /**
   * Checks the chat belongs to the caller and the day's limit before
   * anything is streamed, then relays the tutor's events and records the
   * message once it is done.
   */
  async streamMessage(
    profileId: number,
    referenceId: string,
    message: string,
    signal?: AbortSignal,
    clientMessageId?: string,
    pick: TutorPick = {},
  ): Promise<AsyncGenerator<ChatStreamEvent>> {
    const chat = await this.getOwnChat(profileId, referenceId);
    const claim = await this.admit(profileId, chat, true, clientMessageId);
    if ('reply' in claim) {
      const { reply } = claim;
      return (async function* (): AsyncGenerator<ChatStreamEvent> {
        yield { event: 'done', data: reply };
      })();
    }

    const events = this.httpSendMessage.streamMessage(
      referenceId,
      message,
      signal,
      pick,
    );
    const finish = (reply: ChatReplyDto) =>
      this.finish(chat, claim.reservationId, reply);
    const release = () => this.release(claim.reservationId);
    const record = (metric: TutorMetricInput) =>
      this.recordMetric(claim.questionId, metric);
    const left = questionsLeft(claim.left);

    return (async function* (): AsyncGenerator<ChatStreamEvent> {
      const started = Date.now();
      let firstTextMs: number | null = null;
      // Stays 'left' when the student closes the stream before it ends.
      let outcome: TutorOutcome = 'left';
      let answered: ChatStreamEvent & { event: 'done' };
      try {
        for await (const item of events) {
          if (item.event === 'delta' && firstTextMs === null) {
            firstTextMs = Date.now() - started;
          }
          if (item.event === 'error') outcome = item.data.reason ?? 'failed';
          if (item.event === 'done') {
            await finish(item.data);
            outcome = 'answered';
            answered = item;
            yield { event: 'done', data: { ...item.data, ...left } };
          } else {
            yield item;
          }
        }
      } finally {
        // An error or a student who left frees the id for a retry.
        if (outcome !== 'answered') await release();
        await record({
          outcome,
          latencyMs: Date.now() - started,
          firstTextMs,
          replyChars: answered?.data.answer.length ?? 0,
          ...answered?.meta,
        });
      }
    })();
  }

  /**
   * Lets a question through to the tutor, or answers it without one. A
   * question sent before (same clientMessageId) gets its stored reply, or a
   * 409 while it is still being answered, whatever the day's limit. A new
   * one counts in the student's day: past the limit it gets a 429, and
   * nothing about it is saved.
   */
  private async admit(
    profileId: number,
    chat: ChatModel,
    streamed: boolean,
    clientMessageId?: string,
  ): Promise<
    | { questionId: number; left: number | null; reservationId: number | null }
    | { reply: ChatReplyDto }
  > {
    if (clientMessageId) {
      const stored = await this.chatRepository.findReply(
        chat.id,
        clientMessageId,
      );
      if (stored) return { reply: await this.storedReply(chat, stored) };
    }

    const begun = await this.tutorMetrics.begin({
      profileId,
      chatId: chat.id,
      streamed,
      dailyLimit: this.dailyQuestions,
      totalLimit: this.totalDailyQuestions,
      since: startOfStudyDay(new Date()),
    });
    if (typeof begun === 'string') throw new TutorLimitException(begun);
    const { id: questionId, left } = begun;

    try {
      const claim = await this.claim(chat, clientMessageId);
      if ('reservationId' in claim) return { questionId, left, ...claim };
      // The same question arrived twice at once and the other one got it.
      await this.tutorMetrics.discard(questionId);
      return claim;
    } catch (err) {
      await this.tutorMetrics.discard(questionId);
      throw err;
    }
  }

  /**
   * Without a clientMessageId every send asks the tutor. With one, only the
   * first send does; a repeat gets the stored reply, or a 409 while the
   * first is still being answered.
   */
  private async claim(
    chat: ChatModel,
    clientMessageId?: string,
  ): Promise<{ reservationId: number | null } | { reply: ChatReplyDto }> {
    if (!clientMessageId) return { reservationId: null };

    const result = await this.chatRepository.reserveReply(
      chat.id,
      clientMessageId,
    );
    if ('reservationId' in result) return result;
    return { reply: await this.storedReply(chat, result.existing) };
  }

  private async storedReply(
    chat: ChatModel,
    stored: StoredChatReply,
  ): Promise<ChatReplyDto> {
    if (stored.answer === null) {
      throw new ConflictException('This question is still being answered');
    }
    return {
      answer: stored.answer,
      quickReplies: stored.quickReplies,
      topic: stored.topic ?? '',
      ...(await this.sessionPick(chat.referenceId)),
      suggestedSubject: '',
    };
  }

  // The stored reply has no scenario or subject; the tutor's session does.
  private async sessionPick(referenceId: string) {
    const session = await this.sessionModel
      .findOne({ id: referenceId }, { scenario: 1, subject: 1 })
      .lean()
      .exec();
    return {
      scenario: asScenario(session?.scenario),
      subject: asSubject(session?.subject),
    };
  }

  private async finish(
    chat: ChatModel,
    reservationId: number | null,
    reply: ChatReplyDto,
  ): Promise<void> {
    if (reservationId !== null) {
      await this.chatRepository.saveReply(reservationId, reply);
    }
    await this.chatRepository.recordMessage(chat, reply.topic);
  }

  // Metrics never get in the way of an answer.
  private async recordMetric(
    questionId: number,
    metric: TutorMetricInput,
  ): Promise<void> {
    try {
      await this.tutorMetrics.finish(questionId, metric);
    } catch (err) {
      this.logger.warn(`Could not record a tutor metric: ${err}`);
    }
  }

  private async release(reservationId: number | null): Promise<void> {
    if (reservationId !== null) {
      await this.chatRepository.releaseReply(reservationId);
    }
  }

  async getConversations(profileId: number): Promise<ChatConversationDto[]> {
    // Only each session's first student message comes back ($elemMatch),
    // not the whole conversation.
    const chats = await this.chatRepository.getConversations(profileId);
    // The tutor keeps each conversation's scenario and subject on its session.
    const sessions = chats.length
      ? await this.sessionModel
          .find(
            { id: { $in: chats.map((chat) => chat.referenceId) } },
            {
              id: 1,
              scenario: 1,
              subject: 1,
              messages: { $elemMatch: { role: 'user' } },
            },
          )
          .lean()
          .exec()
      : [];
    const byId = new Map(sessions.map((s) => [s.id, s]));
    return chats.map((chat) => ({
      referenceId: chat.referenceId,
      topic: chat.topic ?? '',
      scenario: asScenario(byId.get(chat.referenceId)?.scenario),
      subject: asSubject(byId.get(chat.referenceId)?.subject),
      preview: previewOf(byId.get(chat.referenceId)?.messages?.[0]?.content),
      createdAt: chat.createdAt,
      lastMessageAt: chat.lastMessageAt,
    }));
  }

  async getMessages(
    profileId: number,
    referenceId: string,
  ): Promise<ChatHistoryMessageDto[]> {
    await this.getOwnChat(profileId, referenceId);
    const session = await this.sessionModel
      .findOne({ id: referenceId })
      .lean()
      .exec();

    return (session?.messages ?? [])
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
        quickReplies:
          m.role === 'assistant'
            ? (m.tooltip ?? []).slice(0, MAX_QUICK_REPLIES)
            : [],
      }));
  }

  // Someone else's conversation answers the same as a missing one.
  private async getOwnChat(
    profileId: number,
    referenceId: string,
  ): Promise<ChatModel> {
    const chat = await this.chatRepository.getChatByReference(
      profileId,
      referenceId,
    );
    if (!chat) throw new NotFoundException('Chat not found');
    return chat;
  }
}
