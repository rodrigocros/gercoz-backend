import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { TechnicalSheetsController } from './technical-sheets.controller';

it('expõe a rota apenas para ADMIN e CHEF', () => {
  expect(Reflect.getMetadata(ROLES_KEY, TechnicalSheetsController)).toEqual([
    'ADMIN',
    'CHEF',
  ]);
  expect(
    typeof TechnicalSheetsController.prototype.findApprovedRevisions,
  ).toBe('function');
});
