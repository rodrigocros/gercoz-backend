import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { DeviationsController } from './deviations.controller';

describe('DeviationsController — permissões', () => {
  it('exige ADMIN ou CHEF na classe', () => {
    expect(Reflect.getMetadata(ROLES_KEY, DeviationsController)).toEqual([
      UserRole.ADMIN,
      UserRole.CHEF,
    ]);
  });
});
