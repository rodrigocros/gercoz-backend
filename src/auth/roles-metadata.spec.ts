import { UserRole } from '@prisma/client';
import { ROLES_KEY } from './decorators/roles.decorator';
import { IngredientsController } from '../ingredients/ingredients.controller';
import { SuppliersController } from '../suppliers/suppliers.controller';

const rolesOf = (controller: object, method?: string) =>
  method
    ? Reflect.getMetadata(ROLES_KEY, (controller as any).prototype[method])
    : Reflect.getMetadata(ROLES_KEY, controller);

describe('roles metadata', () => {
  it('allows ADMIN and CHEF on ingredients, ADMIN-only delete', () => {
    expect(rolesOf(IngredientsController)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
    expect(rolesOf(IngredientsController, 'remove')).toEqual([UserRole.ADMIN]);
    expect(rolesOf(IngredientsController, 'removePurchase')).toEqual([UserRole.ADMIN]);
  });

  it('allows ADMIN and CHEF on suppliers, ADMIN-only delete', () => {
    expect(rolesOf(SuppliersController)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
    expect(rolesOf(SuppliersController, 'remove')).toEqual([UserRole.ADMIN]);
  });
});
