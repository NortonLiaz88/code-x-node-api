import { ProfileController } from './profile.controller';

// The verified access token, as @CurrentUser() hands it to the routes.
const token = { payload: { id: 1 }, ver: 0, sid: 'this-session' };

describe('ProfileController', () => {
  const makeController = () => {
    const service = {
      changePassword: jest.fn(),
      updateProfile: jest.fn(),
    };
    return { service, controller: new ProfileController(service as any) };
  };

  it('hands the token to the password change, which checks and keeps its session', async () => {
    const { service, controller } = makeController();
    const body = { currentPassword: 'antiga1', newPassword: 'nova123' };

    await controller.changePassword(token, body);

    expect(service.changePassword).toHaveBeenCalledWith(1, body, token);
  });

  it('hands the token to the account edit, which checks its session', async () => {
    const { service, controller } = makeController();
    const body = { email: 'nova@example.com' };

    await controller.updateProfile(token, body);

    expect(service.updateProfile).toHaveBeenCalledWith(1, body, token);
  });
});
