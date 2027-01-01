import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SESSION_ENDED } from 'src/main/dto/auth/session-over';
import { RolesGuard } from './roles.guard';
import { CoursesController } from 'src/courses/courses.controller';
import { ProblemReportsController } from 'src/problem-reports/problem-reports.controller';
import { ProgressController } from 'src/progress/progress.controller';
import { StartSessionController } from 'src/presentation/controllers/chat/start-session/start-session.controller';
import { GetUsersContoller } from 'src/presentation/controllers/user/get-users/get-user.controller';
import { UpdateUserController } from 'src/presentation/controllers/user/update-user/update-user.controller';
import { DeleteUserController } from 'src/presentation/controllers/user/delete-user/delete-user.controller';

// Builds the context Nest would pass for a request to controller.method.
const contextFor = (controller: any, method: string, role?: string, ver = 1) =>
  ({
    getHandler: () => controller.prototype[method],
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({
        user: role ? { payload: { id: 9, role }, ver } : undefined,
      }),
    }),
  }) as unknown as ExecutionContext;

const adminRoutes: [any, string][] = [
  [GetUsersContoller, 'handle'],
  [GetUsersContoller, 'findUser'],
  [UpdateUserController, 'update'],
  [DeleteUserController, 'delete'],
  [ProgressController, 'create'],
  [ProgressController, 'findAll'],
  [ProgressController, 'findOne'],
  [ProgressController, 'update'],
  [ProgressController, 'remove'],
];

const studentRoutes: [any, string][] = [
  [CoursesController, 'findActiveUserCourses'],
  [ProgressController, 'getActivityMonthCalendar'],
];

// They write rows of the student's account, so they read it again first.
const currentSessionRoutes: [any, string][] = [
  [CoursesController, 'chooseCourse'],
  [ProblemReportsController, 'report'],
  [StartSessionController, 'handle'],
];

describe('RolesGuard', () => {
  const findUnique = jest.fn();
  const guard = new RolesGuard(new Reflector(), {
    user: { findUnique },
  } as any);

  beforeEach(() => {
    findUnique.mockReset().mockResolvedValue({
      tokenVersion: 1,
      keptSessionId: null,
      createdAt: new Date(0),
    });
  });

  it.each(adminRoutes)(
    'returns 403 for a student on %p.%s',
    async (controller, method) => {
      await expect(
        guard.canActivate(contextFor(controller, method, 'STUDENT')),
      ).rejects.toThrow(ForbiddenException);
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it.each(adminRoutes)(
    'lets an admin call %p.%s',
    async (controller, method) => {
      await expect(
        guard.canActivate(contextFor(controller, method, 'ADMIN')),
      ).resolves.toBe(true);
    },
  );

  it.each(adminRoutes)(
    'refuses %p.%s to an admin whose session is over',
    async (controller, method) => {
      await expect(
        guard.canActivate(contextFor(controller, method, 'ADMIN', 0)),
      ).rejects.toMatchObject({
        status: 401,
        response: { error: SESSION_ENDED },
      });
    },
  );

  it('refuses an admin whose account was deleted', async () => {
    findUnique.mockResolvedValue(null);
    await expect(
      guard.canActivate(contextFor(DeleteUserController, 'delete', 'ADMIN')),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('returns 403 on an admin route when the token has no role', async () => {
    await expect(
      guard.canActivate(contextFor(DeleteUserController, 'delete')),
    ).rejects.toThrow(ForbiddenException);
  });

  it.each(studentRoutes)(
    'lets a student call %p.%s, without reading the account',
    async (controller, method) => {
      await expect(
        guard.canActivate(contextFor(controller, method, 'STUDENT')),
      ).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it.each(currentSessionRoutes)(
    'lets a student with a current session call %p.%s',
    async (controller, method) => {
      await expect(
        guard.canActivate(contextFor(controller, method, 'STUDENT')),
      ).resolves.toBe(true);
    },
  );

  it.each(currentSessionRoutes)(
    'refuses %p.%s when the account was deleted',
    async (controller, method) => {
      findUnique.mockResolvedValue(null);
      await expect(
        guard.canActivate(contextFor(controller, method, 'STUDENT')),
      ).rejects.toMatchObject({
        status: 401,
        response: { error: SESSION_ENDED },
      });
    },
  );
});
