import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';

const roleMetadata = (method: keyof ProductionController) =>
  Reflect.getMetadata(ROLES_KEY, ProductionController.prototype[method]);

describe('ProductionController — permissões e query', () => {
  const service = {
    findAll: jest.fn(),
    exportCsv: jest.fn(),
  };
  const controller = new ProductionController(
    service as unknown as ProductionService,
  );

  it('leitura liberada para COOK', () => {
    for (const method of ['findAll', 'findOne', 'exportCsv'] as const) {
      expect(roleMetadata(method)).toEqual(
        expect.arrayContaining([UserRole.COOK]),
      );
    }
  });

  it('escrita restrita a ADMIN e CHEF', () => {
    for (const method of [
      'create',
      'update',
      'start',
      'cancel',
      'addConsumption',
      'updateConsumption',
      'removeConsumption',
      'addControl',
      'close',
    ] as const) {
      expect(roleMetadata(method)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
    }
  });

  it('correção é só ADMIN', () => {
    expect(roleMetadata('correct')).toEqual([UserRole.ADMIN]);
  });

  it('recusa status inválido na lista', async () => {
    await expect(
      controller.findAll({ status: 'INVALIDO' }, { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa data inválida na lista', async () => {
    await expect(
      controller.findAll({ from: 'nada' }, { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('exporta apenas csv', async () => {
    await expect(
      controller.exportCsv('order-1', 'pdf', { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);

    service.exportCsv.mockResolvedValue('Lote;LOTE-1;CLOSED');
    await expect(
      controller.exportCsv('order-1', 'csv', { restaurantId: 'rest-1' }),
    ).resolves.toContain('LOTE-1');
  });
});
