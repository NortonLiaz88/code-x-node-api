import { PrivacyController } from './privacy.controller';
import { PrivacyService } from './privacy.service';

const token = {
  payload: { id: 7 },
  ver: 0,
  sid: 'a-session',
  iat: 1_800_000_000,
};

// The export and the deletion read the account again before anything else.
describe('PrivacyService from a session that is over', () => {
  const makeService = (account: object | null) => {
    const prisma = {
      user: { findUnique: jest.fn(async () => account) },
      $transaction: jest.fn(),
    };
    const sessions = { find: jest.fn(), deleteMany: jest.fn() };
    const service = new PrivacyService(prisma as any, sessions as any);
    return { service, prisma, sessions };
  };
  const passwordChanged = {
    tokenVersion: 1,
    keptSessionId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
  const ended = { response: { statusCode: 401, error: 'SESSION_ENDED' } };

  it('does not delete the account', async () => {
    const { service, prisma, sessions } = makeService(passwordChanged);

    await expect(service.deleteAccount(7, token)).rejects.toMatchObject(ended);

    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(sessions.deleteMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not export the data', async () => {
    const { service, prisma, sessions } = makeService(passwordChanged);

    await expect(service.exportData(7, token)).rejects.toMatchObject(ended);

    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(sessions.find).not.toHaveBeenCalled();
  });

  it('gets the token from both routes', async () => {
    const service = { exportData: jest.fn(), deleteAccount: jest.fn() };
    const controller = new PrivacyController(service as any);

    await controller.exportData(token);
    await controller.deleteAccount(token);

    expect(service.exportData).toHaveBeenCalledWith(7, token);
    expect(service.deleteAccount).toHaveBeenCalledWith(7, token);
  });
});
