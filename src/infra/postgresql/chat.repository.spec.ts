import { ChatPostgresRepository } from './chat.repository';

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
