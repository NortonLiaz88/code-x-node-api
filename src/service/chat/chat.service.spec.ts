import { ConflictException, NotFoundException } from '@nestjs/common';
import { TutorUnavailableException } from 'src/main/dto/chat/tutor-unavailable.dto';
import { ChatService, PREVIEW_MAX, previewOf } from './chat.service';
import { TutorDailyLimitException } from './tutor-limits';

const chat = {
  id: 7,
  referenceId: '5b8f2c1e-1f3a-4c1d-9a0e-2f6c9d1e7a10',
  profileId: 1,
  topic: null,
  createdAt: new Date('2026-10-11T10:00:00Z'),
  lastMessageAt: new Date('2026-10-11T10:05:00Z'),
};

// The TutorMetric table, as the repository keeps it: a row when a question
// is asked, completed when it ends.
const makeTutorMetrics = () => {
  const rows: Record<string, unknown>[] = [];
  const counted = () =>
    rows.filter(
      (row) => row && ['answered', 'left', 'asking'].includes(`${row.outcome}`),
    ).length;
  return {
    rows,
    begin: jest.fn(async ({ chatId, streamed, dailyLimit }) => {
      const asked = counted();
      if (dailyLimit > 0 && asked >= dailyLimit) return null;
      rows.push({ chatId, streamed, outcome: 'asking' });
      return {
        id: rows.length,
        left: dailyLimit > 0 ? dailyLimit - asked - 1 : null,
      };
    }),
    finish: jest.fn(async (id: number, metric: object) => {
      Object.assign(rows[id - 1], metric);
    }),
    discard: jest.fn(async (id: number) => {
      rows[id - 1] = null;
    }),
  };
};

const makeService = (sessionDoc: unknown = null, dailyQuestions = 100) => {
  const sessionModel = {
    findOne: jest.fn().mockReturnValue({
      lean: () => ({ exec: () => Promise.resolve(sessionDoc) }),
    }),
    find: jest.fn().mockReturnValue({
      lean: () => ({
        exec: () => Promise.resolve([{ id: chat.referenceId, scenario: null }]),
      }),
    }),
  };
  const httpSendMessage = {
    streamMessage: jest.fn(async function* (): AsyncGenerator<{
      event: string;
      data: unknown;
      meta?: unknown;
    }> {
      yield { event: 'delta', data: { text: 'Um laço. ' } };
      yield {
        event: 'done',
        data: { answer: 'Um laço.', quickReplies: [], topic: 'Laços' },
        meta: { provider: 'ollama', model: 'qwen2.5:7b' },
      };
    }),
    sendMessage: jest.fn().mockResolvedValue({
      reply: {
        answer: 'Um laço repete.',
        quickReplies: ['Ver exemplo'],
        topic: 'Laços',
        scenario: '',
        subject: '',
        suggestedSubject: '',
      },
      meta: { provider: 'ollama', model: 'qwen2.5:7b' },
    }),
  };
  const tutorMetrics = makeTutorMetrics();
  // Stored replies by clientMessageId, as the ChatReply table keeps them.
  const replies = new Map<string, { id: number; answer: string | null }>();
  const byId = (id: number) =>
    [...replies.entries()].find(([, row]) => row.id === id);
  const stored = (row: { id: number; answer: string | null }) => ({
    ...row,
    quickReplies: ['Ver exemplo'],
    topic: 'Laços',
    createdAt: new Date(),
  });
  const chatRepository = {
    getChatByReference: jest.fn().mockResolvedValue(chat),
    findReply: jest.fn(async (_chatId: number, clientMessageId: string) => {
      const row = replies.get(clientMessageId);
      return row ? stored(row) : null;
    }),
    getConversations: jest.fn().mockResolvedValue([chat]),
    recordMessage: jest.fn().mockResolvedValue(undefined),
    reserveReply: jest.fn(async (_chatId: number, clientMessageId: string) => {
      const row = replies.get(clientMessageId);
      if (row) return { existing: stored(row) };
      const id = replies.size + 1;
      replies.set(clientMessageId, { id, answer: null });
      return { reservationId: id };
    }),
    saveReply: jest.fn(async (id: number, reply: { answer: string }) => {
      byId(id)[1].answer = reply.answer;
    }),
    releaseReply: jest.fn(async (id: number) => {
      const entry = byId(id);
      if (entry && entry[1].answer === null) replies.delete(entry[0]);
    }),
  };
  const service = new ChatService(
    sessionModel as any,
    {} as any,
    httpSendMessage as any,
    chatRepository as any,
    tutorMetrics as any,
    dailyQuestions,
  );
  return {
    service,
    replies,
    sessionModel,
    httpSendMessage,
    chatRepository,
    tutorMetrics,
  };
};

describe('ChatService', () => {
  it('sends to the tutor and records the message with its topic', async () => {
    const { service, httpSendMessage, chatRepository } = makeService();

    const reply = await service.sendMessage(
      1,
      chat.referenceId,
      'Oi',
      undefined,
      { scenario: 'concept', subject: 'recursion_dp' },
    );

    expect(chatRepository.getChatByReference).toHaveBeenCalledWith(
      1,
      chat.referenceId,
    );
    expect(httpSendMessage.sendMessage).toHaveBeenCalledWith(
      1,
      chat.referenceId,
      'Oi',
      { scenario: 'concept', subject: 'recursion_dp' },
    );
    expect(chatRepository.recordMessage).toHaveBeenCalledWith(chat, 'Laços');
    expect(reply.topic).toBe('Laços');
  });

  it("refuses to send to someone else's conversation", async () => {
    const { service, httpSendMessage, chatRepository } = makeService();
    chatRepository.getChatByReference.mockResolvedValue(null);

    await expect(
      service.sendMessage(2, chat.referenceId, 'Oi'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(httpSendMessage.sendMessage).not.toHaveBeenCalled();
  });

  it('lists conversations with an empty topic when there is none', async () => {
    const { service } = makeService();

    expect(await service.getConversations(1)).toEqual([
      {
        referenceId: chat.referenceId,
        topic: '',
        scenario: '',
        subject: '',
        preview: '',
        createdAt: chat.createdAt,
        lastMessageAt: chat.lastMessageAt,
      },
    ]);
  });

  it("lists each conversation with the tutor's scenario and subject", async () => {
    const { service, sessionModel } = makeService();
    sessionModel.find.mockReturnValue({
      lean: () => ({
        exec: () =>
          Promise.resolve([
            {
              id: chat.referenceId,
              scenario: 'fix_error',
              subject: 'algorithms',
              messages: [
                { role: 'user', content: '  Por que   meu laço\nnão para?  ' },
              ],
            },
          ]),
      }),
    });

    const [conversation] = await service.getConversations(1);

    expect(conversation.scenario).toBe('fix_error');
    expect(conversation.subject).toBe('algorithms');
    expect(conversation.preview).toBe('Por que meu laço não para?');
    // Only the first student message is read, not the whole conversation.
    expect(sessionModel.find).toHaveBeenCalledWith(
      { id: { $in: [chat.referenceId] } },
      {
        id: 1,
        scenario: 1,
        subject: 1,
        messages: { $elemMatch: { role: 'user' } },
      },
    );
  });

  describe('previewOf', () => {
    it('keeps a short message as it is, on one line', () => {
      expect(previewOf('O que é\numa variável?')).toBe('O que é uma variável?');
    });

    it('cuts a long message at the limit with an ellipsis', () => {
      const long = `${'palavra '.repeat(20)}fim`;
      const preview = previewOf(long);
      expect(preview.length).toBeLessThanOrEqual(PREVIEW_MAX);
      expect(preview.endsWith('…')).toBe(true);
      expect(preview).not.toMatch(/\s…$/);
    });

    it('is empty without a student message', () => {
      expect(previewOf(undefined)).toBe('');
      expect(previewOf('   ')).toBe('');
    });

    it('keeps a message of exactly the limit whole', () => {
      const exact = 'a'.repeat(PREVIEW_MAX);
      expect(previewOf(exact)).toBe(exact);
    });
  });

  it('returns the student and tutor messages, without system ones', async () => {
    const { service, sessionModel } = makeService({
      id: chat.referenceId,
      messages: [
        { role: 'system', content: 'regras', tooltip: null },
        { role: 'user', content: 'O que é um laço?', tooltip: null },
        {
          role: 'assistant',
          content: 'Um laço repete.',
          tooltip: ['a', 'b', 'c', 'd'],
        },
      ],
    });

    const messages = await service.getMessages(1, chat.referenceId);

    expect(sessionModel.findOne).toHaveBeenCalledWith({
      id: chat.referenceId,
    });
    expect(messages).toEqual([
      { role: 'user', content: 'O que é um laço?', quickReplies: [] },
      {
        role: 'assistant',
        content: 'Um laço repete.',
        quickReplies: ['a', 'b', 'c'],
      },
    ]);
  });

  it("does not read someone else's messages", async () => {
    const { service, sessionModel, chatRepository } = makeService();
    chatRepository.getChatByReference.mockResolvedValue(null);

    await expect(
      service.getMessages(2, chat.referenceId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(sessionModel.findOne).not.toHaveBeenCalled();
  });

  it('streams the reply and records the message once it is done', async () => {
    const { service, chatRepository } = makeService();

    const events = [];
    for await (const event of await service.streamMessage(
      1,
      chat.referenceId,
      'Oi',
    )) {
      events.push(event.event);
    }

    expect(events).toEqual(['delta', 'done']);
    expect(chatRepository.recordMessage).toHaveBeenCalledWith(chat, 'Laços');
  });

  it("refuses to stream someone else's conversation before it starts", async () => {
    const { service, httpSendMessage, chatRepository } = makeService();
    chatRepository.getChatByReference.mockResolvedValue(null);

    await expect(
      service.streamMessage(2, chat.referenceId, 'Oi'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(httpSendMessage.streamMessage).not.toHaveBeenCalled();
  });

  describe('tutor metrics', () => {
    const drain = async (events: AsyncGenerator<unknown>) => {
      const items = [];
      for await (const item of events) items.push(item);
      return items;
    };

    it('records an answered question with its length and model', async () => {
      const { service, tutorMetrics } = makeService();

      await service.sendMessage(1, chat.referenceId, 'Oi');

      expect(tutorMetrics.rows).toContainEqual({
        chatId: chat.id,
        outcome: 'answered',
        latencyMs: expect.any(Number),
        replyChars: 'Um laço repete.'.length,
        provider: 'ollama',
        model: 'qwen2.5:7b',
        streamed: false,
      });
    });

    it('records why the tutor did not answer', async () => {
      const { service, httpSendMessage, tutorMetrics } = makeService();
      httpSendMessage.sendMessage.mockRejectedValueOnce(
        new TutorUnavailableException('timeout'),
      );

      await expect(
        service.sendMessage(1, chat.referenceId, 'Oi'),
      ).rejects.toBeInstanceOf(TutorUnavailableException);
      expect(tutorMetrics.rows).toContainEqual(
        expect.objectContaining({ outcome: 'timeout', streamed: false }),
      );
    });

    it('still answers when the metric cannot be saved', async () => {
      const { service, tutorMetrics } = makeService();
      tutorMetrics.finish.mockRejectedValueOnce(new Error('db down'));

      const reply = await service.sendMessage(1, chat.referenceId, 'Oi');

      expect(reply.answer).toBe('Um laço repete.');
    });

    it('records a streamed answer with the time to its first text', async () => {
      const { service, tutorMetrics } = makeService();

      const events = await drain(
        await service.streamMessage(1, chat.referenceId, 'Oi'),
      );

      expect(events[events.length - 1]).toEqual({
        event: 'done',
        data: { answer: 'Um laço.', quickReplies: [], topic: 'Laços' },
      });
      expect(tutorMetrics.rows).toContainEqual({
        chatId: chat.id,
        outcome: 'answered',
        latencyMs: expect.any(Number),
        firstTextMs: expect.any(Number),
        replyChars: 'Um laço.'.length,
        provider: 'ollama',
        model: 'qwen2.5:7b',
        streamed: true,
      });
    });

    it('records the reason a stream ended with an error', async () => {
      const { service, httpSendMessage, tutorMetrics } = makeService();
      httpSendMessage.streamMessage.mockImplementationOnce(async function* () {
        yield {
          event: 'error',
          data: { message: 'fora do ar', reason: 'unreachable' },
        };
      });

      await drain(await service.streamMessage(1, chat.referenceId, 'Oi'));

      expect(tutorMetrics.rows).toContainEqual(
        expect.objectContaining({ outcome: 'unreachable', replyChars: 0 }),
      );
    });

    it('records a student who left before the answer ended', async () => {
      const { service, tutorMetrics } = makeService();

      const events = await service.streamMessage(1, chat.referenceId, 'Oi');
      await events.next(); // the first delta
      await events.return(undefined);

      expect(tutorMetrics.rows).toContainEqual(
        expect.objectContaining({ outcome: 'left', streamed: true }),
      );
    });
  });

  describe('with a clientMessageId', () => {
    const clientMessageId = '0f8d2a6e-3b7c-4d21-9f10-6a2b3c4d5e6f';

    it('asks the tutor once and returns the same reply when sent again', async () => {
      const { service, httpSendMessage } = makeService();

      const first = await service.sendMessage(
        1,
        chat.referenceId,
        'Oi',
        clientMessageId,
      );
      const second = await service.sendMessage(
        1,
        chat.referenceId,
        'Oi',
        clientMessageId,
      );

      expect(httpSendMessage.sendMessage).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
    });

    it("takes a repeat's scenario and subject from the tutor's session", async () => {
      const { service, sessionModel } = makeService({
        id: chat.referenceId,
        scenario: 'plan',
        subject: 'algorithms',
      });

      await service.sendMessage(1, chat.referenceId, 'Oi', clientMessageId);
      const again = await service.sendMessage(
        1,
        chat.referenceId,
        'Oi',
        clientMessageId,
      );

      expect(again).toMatchObject({
        scenario: 'plan',
        subject: 'algorithms',
        suggestedSubject: '',
      });
      expect(sessionModel.findOne).toHaveBeenCalledWith(
        { id: chat.referenceId },
        { scenario: 1, subject: 1 },
      );
    });

    it('answers a repeat that arrives while the first is pending with 409', async () => {
      const { service, chatRepository } = makeService();
      await chatRepository.reserveReply(chat.id, clientMessageId);

      await expect(
        service.sendMessage(1, chat.referenceId, 'Oi', clientMessageId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('lets a retry ask again when the tutor failed', async () => {
      const { service, httpSendMessage } = makeService();
      httpSendMessage.sendMessage.mockRejectedValueOnce(new Error('down'));

      await expect(
        service.sendMessage(1, chat.referenceId, 'Oi', clientMessageId),
      ).rejects.toThrow('down');
      const reply = await service.sendMessage(
        1,
        chat.referenceId,
        'Oi',
        clientMessageId,
      );

      expect(httpSendMessage.sendMessage).toHaveBeenCalledTimes(2);
      expect(reply.answer).toBe('Um laço repete.');
    });

    it('streams a repeat as a single done event without asking the tutor', async () => {
      const { service, httpSendMessage } = makeService();
      const collect = async () => {
        const events = [];
        for await (const event of await service.streamMessage(
          1,
          chat.referenceId,
          'Oi',
          undefined,
          clientMessageId,
        )) {
          events.push(event);
        }
        return events;
      };

      await collect();
      const again = await collect();

      expect(httpSendMessage.streamMessage).toHaveBeenCalledTimes(1);
      expect(again).toEqual([
        {
          event: 'done',
          data: {
            answer: 'Um laço.',
            quickReplies: ['Ver exemplo'],
            topic: 'Laços',
            scenario: '',
            subject: '',
            suggestedSubject: '',
          },
        },
      ]);
    });

    it('frees the id when the stream ends with an error', async () => {
      const { service, httpSendMessage, chatRepository } = makeService();
      httpSendMessage.streamMessage.mockImplementationOnce(async function* () {
        yield { event: 'error', data: { message: 'falhou' } };
      });

      const events = [];
      for await (const event of await service.streamMessage(
        1,
        chat.referenceId,
        'Oi',
        undefined,
        clientMessageId,
      )) {
        events.push(event.event);
      }

      expect(events).toEqual(['error']);

      expect(chatRepository.releaseReply).toHaveBeenCalledWith(1);
      expect(chatRepository.recordMessage).not.toHaveBeenCalled();
    });
  });

  describe("the day's questions", () => {
    const clientMessageId = '0f8d2a6e-3b7c-4d21-9f10-6a2b3c4d5e6f';
    const ask = (service: ChatService, id?: string) =>
      service.sendMessage(1, chat.referenceId, 'Oi', id);
    const atTheLimit = async () => {
      const made = makeService(null, 2);
      await ask(made.service);
      await ask(made.service);
      made.httpSendMessage.sendMessage.mockClear();
      made.chatRepository.recordMessage.mockClear();
      return made;
    };
    const calmRefusal = {
      statusCode: 429,
      error: 'TUTOR_DAILY_LIMIT',
      message:
        'Você chegou ao limite de perguntas de hoje. Amanhã você pode perguntar de novo. As lições continuam abertas.',
    };
    afterEach(() => jest.useRealTimers());

    it('answers every question up to the limit', async () => {
      const { service, httpSendMessage } = makeService(null, 2);

      await ask(service);
      await expect(ask(service)).resolves.toMatchObject({ topic: 'Laços' });

      expect(httpSendMessage.sendMessage).toHaveBeenCalledTimes(2);
    });

    it('answers 429 with a calm text after the last one, saving nothing', async () => {
      const { service, httpSendMessage, chatRepository, tutorMetrics } =
        await atTheLimit();

      const refusal = await ask(service, clientMessageId).catch((err) => err);

      expect(refusal).toBeInstanceOf(TutorDailyLimitException);
      expect(refusal.getStatus()).toBe(429);
      expect(refusal.getResponse()).toEqual(calmRefusal);
      expect(httpSendMessage.sendMessage).not.toHaveBeenCalled();
      expect(chatRepository.reserveReply).not.toHaveBeenCalled();
      expect(chatRepository.recordMessage).not.toHaveBeenCalled();
      expect(tutorMetrics.rows).toHaveLength(2);
    });

    it('answers the same before a stream starts', async () => {
      const { service, httpSendMessage, chatRepository, tutorMetrics } =
        await atTheLimit();

      const refusal = await service
        .streamMessage(1, chat.referenceId, 'Oi', undefined, clientMessageId)
        .catch((err) => err);

      expect(refusal).toBeInstanceOf(TutorDailyLimitException);
      expect(refusal.getResponse()).toEqual(calmRefusal);
      expect(httpSendMessage.streamMessage).not.toHaveBeenCalled();
      expect(chatRepository.reserveReply).not.toHaveBeenCalled();
      expect(tutorMetrics.rows).toHaveLength(2);
    });

    it('counts the questions of both routes together', async () => {
      const { service } = makeService(null, 2);

      await ask(service);
      for await (const event of await service.streamMessage(
        1,
        chat.referenceId,
        'Oi',
      )) {
        void event;
      }

      await expect(ask(service)).rejects.toBeInstanceOf(
        TutorDailyLimitException,
      );
    });

    it('lets one of two questions sent together at the last place through', async () => {
      const { service, httpSendMessage } = makeService(null, 1);

      const results = await Promise.allSettled([ask(service), ask(service)]);

      expect(results.map((result) => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(httpSendMessage.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('still gives the stored answer of a question sent before', async () => {
      const { service, httpSendMessage } = makeService(null, 1);
      const first = await ask(service, clientMessageId);

      await expect(ask(service, clientMessageId)).resolves.toMatchObject({
        answer: first.answer,
      });
      expect(httpSendMessage.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('does not count a question that never reached the tutor', async () => {
      const { service, httpSendMessage } = makeService(null, 1);
      httpSendMessage.sendMessage.mockRejectedValueOnce(
        new TutorUnavailableException('unreachable'),
      );

      await expect(ask(service)).rejects.toBeInstanceOf(
        TutorUnavailableException,
      );

      await expect(ask(service)).resolves.toMatchObject({ topic: 'Laços' });
    });

    it.each(['timeout', 'failed'] as const)(
      'does not count a question that ended in %s, so trying again is free',
      async (reason) => {
        const { service, httpSendMessage } = makeService(null, 1);
        httpSendMessage.sendMessage.mockRejectedValueOnce(
          new TutorUnavailableException(reason),
        );
        await expect(ask(service)).rejects.toBeInstanceOf(
          TutorUnavailableException,
        );

        await expect(ask(service)).resolves.toMatchObject({ topic: 'Laços' });
        await expect(ask(service)).rejects.toBeInstanceOf(
          TutorDailyLimitException,
        );
      },
    );

    it('says how many questions are left from 10 down, on both routes', async () => {
      const { service } = makeService(null, 12);
      const left = [];

      for (let i = 0; i < 6; i++) {
        left.push((await ask(service)).questionsLeft);
        for await (const event of await service.streamMessage(
          1,
          chat.referenceId,
          'Oi',
        )) {
          if (event.event === 'done') left.push(event.data.questionsLeft);
        }
      }

      expect(left).toEqual([undefined, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    });

    it('says nothing about questions left when there is no limit, or for a stored answer', async () => {
      const unlimited = makeService(null, 0);
      expect(await ask(unlimited.service)).not.toHaveProperty('questionsLeft');

      const { service } = makeService(null, 5);
      expect(await ask(service, clientMessageId)).toHaveProperty(
        'questionsLeft',
        4,
      );
      expect(await ask(service, clientMessageId)).not.toHaveProperty(
        'questionsLeft',
      );
    });

    it('does not save the number of questions left with the answer', async () => {
      const { service, chatRepository } = makeService(null, 5);

      await ask(service, clientMessageId);

      expect(chatRepository.saveReply.mock.calls[0][1]).not.toHaveProperty(
        'questionsLeft',
      );
    });

    it('forgets the question when the same id got its answer in the meantime', async () => {
      const {
        service,
        chatRepository,
        tutorMetrics,
        httpSendMessage,
        replies,
      } = makeService(null, 5);
      // The other request answered it after this one looked.
      chatRepository.findReply.mockResolvedValueOnce(null);
      replies.set(clientMessageId, { id: 1, answer: 'Um laço repete.' });

      const reply = await ask(service, clientMessageId);

      expect(reply.answer).toBe('Um laço repete.');
      expect(httpSendMessage.sendMessage).not.toHaveBeenCalled();
      expect(tutorMetrics.discard).toHaveBeenCalledTimes(1);
      expect(tutorMetrics.rows.filter(Boolean)).toHaveLength(0);
      // It took none of the day's questions.
      for (let i = 0; i < 5; i++) await ask(service);
    });

    it('has no limit when it is 0', async () => {
      const { service, tutorMetrics } = makeService(null, 0);

      for (let i = 0; i < 5; i++) await ask(service);

      expect(tutorMetrics.rows).toHaveLength(5);
      expect(tutorMetrics.begin).toHaveBeenLastCalledWith(
        expect.objectContaining({ dailyLimit: 0 }),
      );
    });

    it("counts the student's own questions since midnight in São Paulo", async () => {
      // 23:30 on 9 March in São Paulo.
      jest.useFakeTimers({ now: new Date('2027-03-10T02:30:00Z') });
      const { service, tutorMetrics } = makeService(null, 100);

      await service.sendMessage(4, chat.referenceId, 'Oi');

      expect(tutorMetrics.begin).toHaveBeenCalledWith({
        profileId: 4,
        chatId: chat.id,
        streamed: false,
        dailyLimit: 100,
        since: new Date('2027-03-09T03:00:00Z'),
      });
    });

    it('forgets the question when the same id is already being answered', async () => {
      const { service, chatRepository, tutorMetrics } = makeService();
      // The other request claimed the id after this one looked.
      chatRepository.findReply.mockResolvedValueOnce(null);
      await chatRepository.reserveReply(chat.id, clientMessageId);

      await expect(ask(service, clientMessageId)).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(tutorMetrics.rows.filter(Boolean)).toHaveLength(0);
    });
  });
});
