import {
  ChatPostgresRepository,
  STALE_RESERVATION_MS,
} from './chat.repository';

describe('ChatPostgresRepository.recordMessage', () => {
  afterEach(() => jest.useRealTimers());

  it('counts the day of a question to the tutor as a study day', async () => {
    // 23:30 on 9 March in São Paulo.
    jest.useFakeTimers({ now: new Date('2027-03-10T02:30:00Z') });
    const prisma = {
      chat: { update: jest.fn().mockResolvedValue({}) },
      studyDay: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const repository = new ChatPostgresRepository(prisma as any);

    await repository.recordMessage({ id: 9, profileId: 4 } as any, 'Laços');

    expect(prisma.chat.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { lastMessageAt: new Date('2027-03-10T02:30:00Z'), topic: 'Laços' },
    });
    expect(prisma.studyDay.createMany).toHaveBeenCalledWith({
      data: [{ profileId: 4, day: new Date('2027-03-09T00:00:00Z') }],
      skipDuplicates: true,
    });
  });
});

describe('ChatPostgresRepository.findReply', () => {
  const reply = (answer: string | null, ageMs: number) => ({
    id: 1,
    answer,
    quickReplies: [],
    topic: null,
    createdAt: new Date(Date.now() - ageMs),
  });
  const find = async (row: unknown) => {
    const prisma = { chatReply: { findUnique: jest.fn(async () => row) } };
    const repository = new ChatPostgresRepository(prisma as any);
    const found = await repository.findReply(7, 'an-id');
    expect(prisma.chatReply.findUnique).toHaveBeenCalledWith({
      where: {
        chatId_clientMessageId: { chatId: 7, clientMessageId: 'an-id' },
      },
    });
    return found;
  };

  it('finds an answered question, however old', async () => {
    const row = reply('Um laço.', 10 * STALE_RESERVATION_MS);
    expect(await find(row)).toBe(row);
  });

  it('finds a question that is being answered', async () => {
    const row = reply(null, 1000);
    expect(await find(row)).toBe(row);
  });

  it('finds nothing for a new question', async () => {
    expect(await find(null)).toBeNull();
  });

  it('finds nothing for one nobody is answering any more, so it is asked again', async () => {
    expect(await find(reply(null, STALE_RESERVATION_MS + 1000))).toBeNull();
  });
});
