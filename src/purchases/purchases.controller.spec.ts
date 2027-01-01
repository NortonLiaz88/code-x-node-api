import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from 'src/main/usecases/auth/roles.guard';
import { PurchasesController } from './purchases.controller';

const rolesOf = (route: keyof PurchasesController) =>
  new Reflector().getAllAndOverride(ROLES_KEY, [
    PurchasesController.prototype[route],
    PurchasesController,
  ]);

describe('PurchasesController', () => {
  it('adds an item only for an admin, while the store is not open', () => {
    expect(rolesOf('buyNewItem')).toEqual(['ADMIN']);
  });

  it('lets every student see the store and what they have', () => {
    expect(rolesOf('findAll')).toBeUndefined();
    expect(rolesOf('findMyAssets')).toBeUndefined();
  });
});
