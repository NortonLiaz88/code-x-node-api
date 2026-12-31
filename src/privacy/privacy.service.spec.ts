import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrivacyService } from './privacy.service';

const lower = (model: string) => model[0].toLowerCase() + model.slice(1);

// A Prisma stand-in that records which model each delete targets.
const makeService = (user: unknown) => {
  const calls: string[] = [];
  const order: string[] = [];
  const model = (name: string) => ({
    findUnique: jest.fn(async () => user),
    deleteMany: jest.fn(() => `${name}.deleteMany`),
    delete: jest.fn(() => `${name}.delete`),
  });
  const prisma = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key === '$transaction') {
        return jest.fn(async (ops: string[]) => {
          order.push('postgres');
          calls.push(...ops);
        });
      }
      return (target[key] ??= model(key));
    },
  });
  const sessions = {
    find: jest.fn(() => ({
      lean: () => ({
        exec: async () => [
          {
            id: 'session-1',
            messages: [
              { role: 'system', content: 'Você é um tutor...' },
              { role: 'user', content: 'O que é uma variável?' },
              { role: 'assistant', content: 'Uma variável guarda um valor.' },
            ],
          },
        ],
      }),
    })),
    deleteMany: jest.fn(() => ({
      exec: async () => {
        order.push('mongo');
      },
    })),
  };
  const service = new PrivacyService(prisma as any, sessions as any);
  return { service, calls, order, sessions, prisma };
};

const storedUser = {
  id: 7,
  email: 'ana@example.com',
  username: 'ana',
  profile: {
    id: 3,
    chat: [
      { referenceId: 'session-1', name: 'Variáveis' },
      { referenceId: null, name: 'Sem sessão' },
    ],
  },
};

// Every model that holds a foreign key to a user-owned model, found from the
// Prisma schema, so a new table linked to users can't be forgotten.
const userOwnedModels = () => {
  const models = Prisma.dmmf.datamodel.models;
  const owned = new Map<string, boolean>(); // model -> deleted by cascade
  const visit = (parent: string) => {
    for (const model of models) {
      for (const field of model.fields) {
        if (
          field.type === parent &&
          field.relationFromFields?.length &&
          !owned.has(model.name)
        ) {
          owned.set(model.name, field.relationOnDelete === 'Cascade');
          visit(model.name);
        }
      }
    }
  };
  visit('User');
  return owned;
};

describe('PrivacyService.deleteAccount', () => {
  it('deletes every table linked to the user, or leaves it to a cascade', async () => {
    const { service, calls } = makeService(storedUser);

    await service.deleteAccount(7);

    const deleted = new Set(calls.map((call) => call.split('.')[0]));
    for (const [model, cascades] of userOwnedModels()) {
      expect({ model, handled: cascades || deleted.has(lower(model)) }).toEqual(
        { model, handled: true },
      );
    }
    expect(calls[calls.length - 1]).toBe('user.delete');
  });

  // Which option each answer was is in the answer's own row.
  it('deletes the answers, and with them which options were chosen', async () => {
    const { service, calls } = makeService(storedUser);

    await service.deleteAccount(7);

    expect(calls).toContain('userActivity.deleteMany');
  });

  it('deletes the problem reports the student sent', async () => {
    const { service, calls, prisma } = makeService(storedUser);

    await service.deleteAccount(7);

    expect(calls).toContain('problemReport.deleteMany');
    expect((prisma.problemReport as any).deleteMany).toHaveBeenCalledWith({
      where: { userId: 7 },
    });
  });

  it('deletes the tutor sessions first', async () => {
    const { service, sessions, order } = makeService(storedUser);

    await service.deleteAccount(7);

    expect(sessions.deleteMany).toHaveBeenCalledWith({
      id: { $in: ['session-1'] },
    });
    expect(order).toEqual(['mongo', 'postgres']);
  });

  it('skips Mongo for a student who never chatted', async () => {
    const { service, sessions } = makeService({
      id: 7,
      email: 'ana@example.com',
      profile: null,
    });

    await service.deleteAccount(7);

    expect(sessions.deleteMany).not.toHaveBeenCalled();
  });

  it('leaves the beta list too, which holds the email in lower case', async () => {
    const { service, prisma } = makeService({
      ...storedUser,
      email: 'Ana@Example.com',
    });

    await service.deleteAccount(7);

    expect((prisma.waitlistEntry as any).deleteMany).toHaveBeenCalledWith({
      where: { email: 'ana@example.com' },
    });
  });

  it('answers 404 for an account that is already gone', async () => {
    const { service } = makeService(null);

    await expect(service.deleteAccount(7)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('PrivacyService.exportData', () => {
  it("includes the student's conversations without the tutor's instructions", async () => {
    const { service } = makeService(storedUser);

    const data = await service.exportData(7);

    expect(data.chats[0].messages).toEqual([
      { role: 'user', content: 'O que é uma variável?' },
      { role: 'assistant', content: 'Uma variável guarda um valor.' },
    ]);
    expect(data.chats[1].messages).toEqual([]);
    expect(data.account).toMatchObject({ email: 'ana@example.com' });
  });

  it('includes the study days, as dates', async () => {
    const { service, prisma } = makeService({
      ...storedUser,
      profile: {
        ...storedUser.profile,
        studyDays: [{ day: new Date('2027-03-09T00:00:00Z') }],
      },
    });

    const data = await service.exportData(7);

    const { select } = (prisma.user as any).findUnique.mock.calls[0][0];
    expect(select.profile.include.studyDays).toBeTruthy();
    expect(data.profile.studyDays).toEqual(['2027-03-09']);
  });

  it('includes every answer whole: the option, the try and the version', async () => {
    const answer = {
      correct: false,
      revealed: false,
      choice: 'b',
      attempt: 1,
      recordId: 'py-V2-1',
      recordVersion: 2,
    };
    const { service, prisma } = makeService({
      ...storedUser,
      userCourse: [{ userActivities: [answer] }],
    });

    const data = await service.exportData(7);

    // `true` selects every column of the answer, the new ones included.
    const { select } = (prisma.user as any).findUnique.mock.calls[0][0];
    expect(select.userCourse.include.userActivities).toBe(true);
    expect(data.account.userCourse[0].userActivities).toEqual([answer]);
  });

  it('includes the requests to change the email, never the hash of a code', async () => {
    const request = {
      newEmail: 'nova@example.com',
      createdAt: new Date('2027-01-02T15:00:00Z'),
      expiresAt: new Date('2027-01-02T15:15:00Z'),
      usedAt: null,
      endedAt: null,
    };
    const { service, prisma } = makeService({
      ...storedUser,
      emailChanges: [request],
    });

    const data = await service.exportData(7);

    const { select } = (prisma.user as any).findUnique.mock.calls[0][0];
    expect(Object.keys(select.emailChanges.select).sort()).toEqual(
      Object.keys(request).sort(),
    );
    expect(data.account.emailChanges).toEqual([request]);
  });

  it('includes the problem reports the student sent, whole', async () => {
    const report = {
      id: 12,
      kind: 'lesson_error',
      text: 'A opção b também está certa.',
      screen: 'lesson',
      lessonRecordId: 'py-V2-1',
      lessonVersion: 2,
    };
    const { service, prisma } = makeService({
      ...storedUser,
      problemReports: [report],
    });

    const data = await service.exportData(7);

    const { select } = (prisma.user as any).findUnique.mock.calls[0][0];
    // Every column but the account's own id.
    expect(Object.keys(select.problemReports.select).sort()).toEqual([
      'androidVersion',
      'appVersion',
      'createdAt',
      'deviceModel',
      'id',
      'kind',
      'lessonRecordId',
      'lessonReferenceId',
      'lessonVersion',
      'resolvedAt',
      'screen',
      'text',
    ]);
    expect(data.account.problemReports).toEqual([report]);
  });

  it('never selects the password', async () => {
    const { service, prisma } = makeService(storedUser);

    await service.exportData(7);

    const { select } = (prisma.user as any).findUnique.mock.calls[0][0];
    expect(select).not.toHaveProperty('password');
    expect(select).not.toHaveProperty('passwordResets');
  });
});
