import { ProfileController } from './profile.controller';

// The verified access token, as @CurrentUser() hands it to the routes.
const token = { payload: { id: 1 }, sid: 'this-session' };

describe('ProfileController', () => {
  const makeController = () => {
    const service = {
      changePassword: jest.fn(),
    };
    return { service, controller: new ProfileController(service as any) };
  };

  it('says which session changed the password, so it stays signed in', async () => {
    const { service, controller } = makeController();
    const body = { currentPassword: 'antiga1', newPassword: 'nova123' };

    await controller.changePassword(token, body);

    expect(service.changePassword).toHaveBeenCalledWith(
      1,
      body,
      'this-session',
    );
  });
});
