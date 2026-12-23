import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  LeftoverPolicy,
  MeasurementBase,
  RevisionStatus,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { TechnicalSheetsService } from './technical-sheets.service';
import { PrismaService } from '../common/prisma.service';

const plIngredient = {
  id: 'ing-1',
  name: 'Insumo PL',
  unit: Unit.KG,
  costPrice: 10,
  supplier: null,
};

const pcIngredient = {
  id: 'ing-2',
  name: 'Insumo PC',
  unit: Unit.KG,
  costPrice: 20,
  supplier: { name: 'Fornecedor PC' },
};

const pbIngredient = {
  id: 'ing-3',
  name: 'Insumo PB',
  unit: Unit.KG,
  costPrice: 10,
  supplier: null,
};

const plItemFixture = {
  id: 'item-pl',
  revisionId: 'rev-2',
  sortOrder: 0,
  kind: SheetItemKind.INGREDIENT,
  ingredientId: 'ing-1',
  subrecipeRevisionId: null,
  base: MeasurementBase.PL,
  quantity: 2,
  unit: Unit.KG,
  yieldRole: YieldRole.CONTRIBUTING,
  fc: 1.1,
  fco: 1.3,
  notes: null,
  ingredient: plIngredient,
};

const pcItemFixture = {
  id: 'item-pc',
  revisionId: 'rev-2',
  sortOrder: 1,
  kind: SheetItemKind.INGREDIENT,
  ingredientId: 'ing-2',
  subrecipeRevisionId: null,
  base: MeasurementBase.PC,
  quantity: 1,
  unit: Unit.KG,
  yieldRole: YieldRole.CONTRIBUTING,
  fc: 1.1,
  fco: 0.72,
  notes: null,
  ingredient: pcIngredient,
};

const pbItemFixture = {
  id: 'item-pb',
  revisionId: 'rev-2',
  sortOrder: 2,
  kind: SheetItemKind.INGREDIENT,
  ingredientId: 'ing-3',
  subrecipeRevisionId: null,
  base: MeasurementBase.PB,
  quantity: 0.5,
  unit: Unit.KG,
  yieldRole: YieldRole.CONTRIBUTING,
  fc: null,
  fco: null,
  notes: null,
  ingredient: pbIngredient,
};

const revisionFixture = {
  id: 'rev-2',
  sheetId: 'sheet-1',
  revisionNumber: 2,
  status: RevisionStatus.IN_REVIEW,
  yieldWeight: 3.6,
  yieldUnit: Unit.KG,
  yieldMode: YieldMode.FORMULATION,
  standardPortion: 150,
  portionUnit: Unit.G,
  plannedPortions: null,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  packagingCost: null,
  otherCosts: null,
  changeReason: 'Versão inicial',
  notes: null,
  createdBy: 'user-1',
  approvedBy: null,
  approvedAt: null,
  validFrom: null,
  supersededAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const inReviewRevision = {
  ...revisionFixture,
  items: [plItemFixture, pcItemFixture, pbItemFixture],
};

const approvedRevision = {
  ...revisionFixture,
  status: RevisionStatus.APPROVED,
  plannedPortions: 24,
  approvedBy: 'user-9',
  approvedAt: new Date('2026-01-02'),
  validFrom: new Date('2026-01-02'),
  items: [plItemFixture, pcItemFixture, pbItemFixture],
};

const draftRevision = {
  ...revisionFixture,
  id: 'rev-1',
  revisionNumber: 1,
  status: RevisionStatus.DRAFT,
  items: [plItemFixture, pcItemFixture, pbItemFixture],
};

const mockPrisma = {
  technicalSheetRevision: {
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  sheetItem: {
    findMany: jest.fn(),
    deleteMany: jest.fn(),
    createMany: jest.fn(),
  },
  yieldCatalogFactor: { findMany: jest.fn() },
  auditLog: { create: jest.fn() },
  $queryRaw: jest.fn(),
  $transaction: jest.fn(),
};

describe('TechnicalSheetsService — envio e aprovação', () => {
  let service: TechnicalSheetsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: any) =>
      cb(mockPrisma),
    );
    mockPrisma.sheetItem.findMany.mockResolvedValue([]);
    mockPrisma.technicalSheetRevision.updateMany.mockResolvedValue({
      count: 0,
    });
    mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    mockPrisma.$queryRaw.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TechnicalSheetsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<TechnicalSheetsService>(TechnicalSheetsService);
  });

  describe('submitRevision', () => {
    it('leva uma revisão DRAFT para IN_REVIEW e devolve o detalhe atualizado', async () => {
      const submitted = { ...draftRevision, status: RevisionStatus.IN_REVIEW };
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(draftRevision)
        .mockResolvedValueOnce(submitted);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(submitted);

      const result = await service.submitRevision('sheet-1', 'rev-1', 'rest-1');

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'rev-1',
          sheetId: 'sheet-1',
          sheet: { restaurantId: 'rest-1' },
        },
      });
      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith({
        where: { id: 'rev-1' },
        data: { status: RevisionStatus.IN_REVIEW },
      });
      expect(result).toMatchObject(submitted);
    });

    it('lança ConflictException para revisão já aprovada', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        approvedRevision,
      );

      await expect(
        service.submitRevision('sheet-1', 'rev-2', 'rest-1'),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
    });

    it('lança ConflictException para revisão já em revisão', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        inReviewRevision,
      );

      await expect(
        service.submitRevision('sheet-1', 'rev-2', 'rest-1'),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
    });

    it('lança NotFoundException para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.submitRevision('sheet-1', 'rev-1', 'rest-2'),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
    });
  });

  describe('approveRevision', () => {
    it('trava a ficha dentro da transação antes de reler e das escritas dependentes do status', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(approvedRevision);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(
        approvedRevision,
      );

      await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

      // Um único SELECT ... FOR UPDATE na ficha serializa aprovações concorrentes.
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      const [query, ...values] = mockPrisma.$queryRaw.mock.calls[0];
      expect(query.join('?')).toContain('FOR UPDATE');
      expect(values).toEqual(['sheet-1']);

      // A releitura escopada acontece depois do lock, já com o estado confirmado
      // pela transação concorrente (se houver).
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.technicalSheetRevision.findFirst.mock.invocationCallOrder[0],
      );
      // E o lock precede as escritas que dependem do status relido.
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.technicalSheetRevision.updateMany.mock
          .invocationCallOrder[0],
      );
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.technicalSheetRevision.update.mock.invocationCallOrder[0],
      );
    });

    it('aprova uma revisão IN_REVIEW gravando approvedAt, approvedBy, validFrom e supersededAt null', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(approvedRevision);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(
        approvedRevision,
      );

      const result = await service.approveRevision(
        'sheet-1',
        'rev-2',
        'user-9',
        'rest-1',
      );

      expect(
        mockPrisma.technicalSheetRevision.findFirst,
      ).toHaveBeenNthCalledWith(1, {
        where: {
          id: 'rev-2',
          sheetId: 'sheet-1',
          sheet: { restaurantId: 'rest-1' },
        },
        include: { items: true },
      });

      const updateArg =
        mockPrisma.technicalSheetRevision.update.mock.calls[0][0];
      expect(updateArg.where).toEqual({ id: 'rev-2' });
      expect(updateArg.data).toEqual(
        expect.objectContaining({
          status: RevisionStatus.APPROVED,
          approvedBy: 'user-9',
          supersededAt: null,
        }),
      );
      expect(updateArg.data.approvedAt).toBeInstanceOf(Date);
      expect(updateArg.data.validFrom).toBe(updateArg.data.approvedAt);
      // Sem fator referenciado nos itens, a checagem de congelamento nem consulta o banco.
      expect(mockPrisma.yieldCatalogFactor.findMany).not.toHaveBeenCalled();
      expect(result).toMatchObject(approvedRevision);
    });

    it('supersede a aprovação anterior da mesma ficha com o mesmo instante', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(approvedRevision);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(
        approvedRevision,
      );
      mockPrisma.technicalSheetRevision.updateMany.mockResolvedValue({
        count: 1,
      });

      await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

      const approvedAt =
        mockPrisma.technicalSheetRevision.update.mock.calls[0][0].data
          .approvedAt;
      expect(mockPrisma.technicalSheetRevision.updateMany).toHaveBeenCalledWith(
        {
          where: {
            sheetId: 'sheet-1',
            status: RevisionStatus.APPROVED,
            id: { not: 'rev-2' },
            supersededAt: null,
          },
          data: { supersededAt: approvedAt },
        },
      );
      expect(
        mockPrisma.technicalSheetRevision.updateMany.mock
          .invocationCallOrder[0],
      ).toBeLessThan(
        mockPrisma.technicalSheetRevision.update.mock.invocationCallOrder[0],
      );
    });

    it('grava um AuditLog da aprovação', async () => {
      mockPrisma.technicalSheetRevision.findFirst
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(inReviewRevision)
        .mockResolvedValueOnce(approvedRevision);
      mockPrisma.technicalSheetRevision.update.mockResolvedValue(
        approvedRevision,
      );

      await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          restaurantId: 'rest-1',
          userId: 'user-9',
          entity: 'TechnicalSheetRevision',
          entityId: 'rev-2',
          action: 'APPROVE',
          before: { status: 'IN_REVIEW' },
          after: { status: 'APPROVED' },
        },
      });
    });

    it('recusa aprovar revisão cujo fator não existe mais no catálogo', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
        ...inReviewRevision,
        yieldWeight: 1,
        items: [
          {
            ...pcItemFixture,
            factorId: 'factor-fc',
            fcoFactorId: 'factor-fco',
            factorSource: 'FACTOR',
          },
        ],
      });
      mockPrisma.yieldCatalogFactor.findMany.mockResolvedValue([
        { id: 'factor-fc' },
      ]);

      await expect(
        service.approveRevision('sheet-1', 'rev-2', 'user-1', 'rest-1'),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: RevisionStatus.APPROVED }),
        }),
      );
    });

    it('aprova revisão com fatores existentes no catálogo', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
        ...inReviewRevision,
        yieldWeight: 1,
        items: [
          {
            ...pcItemFixture,
            factorId: 'factor-fc',
            fcoFactorId: 'factor-fco',
            factorSource: 'FACTOR',
          },
        ],
      });
      mockPrisma.yieldCatalogFactor.findMany.mockResolvedValue([
        { id: 'factor-fc' },
        { id: 'factor-fco' },
      ]);

      await service.approveRevision('sheet-1', 'rev-2', 'user-1', 'rest-1');

      expect(mockPrisma.yieldCatalogFactor.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['factor-fc', 'factor-fco'] } },
        select: { id: true },
      });
      expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rev-2' },
          data: expect.objectContaining({ status: RevisionStatus.APPROVED }),
        }),
      );
    });

    it('lança ConflictException para revisão em DRAFT sem escrever nada', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        draftRevision,
      );

      await expect(
        service.approveRevision('sheet-1', 'rev-1', 'user-9', 'rest-1'),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
      expect(
        mockPrisma.technicalSheetRevision.updateMany,
      ).not.toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('lança NotFoundException para revisão de outro restaurante', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

      await expect(
        service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-2'),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
    });

    describe('validação de conteúdo', () => {
      const expectRejected = async (revision: any) => {
        mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(revision);

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(BadRequestException);

        expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
        expect(
          mockPrisma.technicalSheetRevision.updateMany,
        ).not.toHaveBeenCalled();
        expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      };

      it('rejeita revisão sem itens', async () => {
        await expectRejected({ ...inReviewRevision, items: [] });
      });

      it('rejeita revisão sem yieldWeight', async () => {
        await expectRejected({ ...inReviewRevision, yieldWeight: null });
      });

      it('rejeita revisão com yieldWeight zero', async () => {
        await expectRejected({ ...inReviewRevision, yieldWeight: 0 });
      });

      it('rejeita revisão sem standardPortion', async () => {
        await expectRejected({ ...inReviewRevision, standardPortion: null });
      });

      it('rejeita item PL sem fc', async () => {
        await expectRejected({
          ...inReviewRevision,
          items: [{ ...plItemFixture, fc: null }],
        });
      });

      it('rejeita item PC sem fc', async () => {
        await expectRejected({
          ...inReviewRevision,
          items: [{ ...pcItemFixture, fc: null }],
        });
      });

      it('rejeita item PC sem fco', async () => {
        await expectRejected({
          ...inReviewRevision,
          items: [{ ...pcItemFixture, fco: null }],
        });
      });

      it('não avança para a checagem de ciclos antes de validar o conteúdo', async () => {
        mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
          ...inReviewRevision,
          items: [],
        });

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(BadRequestException);

        expect(mockPrisma.sheetItem.findMany).not.toHaveBeenCalled();
      });
    });

    describe('plannedPortions', () => {
      it('calcula floor(convertQuantity(3.6 KG → G) / 150 G) = 24 quando ausente', async () => {
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(inReviewRevision)
          .mockResolvedValueOnce(inReviewRevision)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(
          mockPrisma.technicalSheetRevision.update.mock.calls[0][0].data
            .plannedPortions,
        ).toBe(24);
      });

      it('converte unidades entre porção e rendimento (3600 G / 0.15 KG = 24)', async () => {
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce({
            ...inReviewRevision,
            yieldWeight: 3600,
            yieldUnit: Unit.G,
            standardPortion: 0.15,
            portionUnit: Unit.KG,
          })
          .mockResolvedValueOnce({
            ...inReviewRevision,
            yieldWeight: 3600,
            yieldUnit: Unit.G,
            standardPortion: 0.15,
            portionUnit: Unit.KG,
          })
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(
          mockPrisma.technicalSheetRevision.update.mock.calls[0][0].data
            .plannedPortions,
        ).toBe(24);
      });

      it('preserva plannedPortions já definido na revisão', async () => {
        const withPortions = { ...inReviewRevision, plannedPortions: 20 };
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(withPortions)
          .mockResolvedValueOnce(withPortions)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(
          mockPrisma.technicalSheetRevision.update.mock.calls[0][0].data
            .plannedPortions,
        ).toBe(20);
      });

      it('rejeita plannedPortions que excedem o rendimento', async () => {
        mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
          ...inReviewRevision,
          plannedPortions: 30,
        });

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(BadRequestException);

        expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
      });

      it('em modo COMPONENT grava snapshot do rendimento derivado e das porções', async () => {
        const componentRevision = {
          ...inReviewRevision,
          yieldMode: YieldMode.COMPONENT,
          yieldWeight: null,
          standardPortion: 100,
          portionUnit: Unit.G,
          items: [
            {
              ...pbItemFixture,
              base: MeasurementBase.PL,
              quantity: 1,
              fc: 1,
              fco: 2.8,
            },
            {
              ...plItemFixture,
              base: MeasurementBase.DIRECT,
              quantity: 2,
              unit: Unit.L,
              yieldRole: YieldRole.AUXILIARY,
              fc: null,
              fco: null,
              ingredient: {
                ...plIngredient,
                id: 'ing-water',
                name: 'Água',
                unit: Unit.L,
                costPrice: 0,
              },
            },
          ],
        };
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(componentRevision)
          .mockResolvedValueOnce(componentRevision)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        const data =
          mockPrisma.technicalSheetRevision.update.mock.calls[0][0].data;
        expect(data.yieldWeight).toBeCloseTo(2.8, 10);
        expect(data.plannedPortions).toBe(28);
      });

      it('rejeita unidades incompatíveis mesmo com plannedPortions já definido', async () => {
        mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
          ...inReviewRevision,
          plannedPortions: 24,
          yieldWeight: 3.6,
          yieldUnit: Unit.KG,
          standardPortion: 150,
          portionUnit: Unit.UN,
        });

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(BadRequestException);

        expect(
          mockPrisma.technicalSheetRevision.updateMany,
        ).not.toHaveBeenCalled();
        expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
        expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      });

      it('traduz unidade de dimensão incompatível em 400 sem escrever nada', async () => {
        mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
          ...inReviewRevision,
          plannedPortions: null,
          yieldWeight: 1,
          yieldUnit: Unit.KG,
          standardPortion: 100,
          portionUnit: Unit.UN,
        });

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(BadRequestException);

        expect(
          mockPrisma.technicalSheetRevision.updateMany,
        ).not.toHaveBeenCalled();
        expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
        expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      });
    });

    describe('coerência rendimento × PC dos contribuintes', () => {
      it('bloqueia aprovação quando rendimento excede o total de PC dos contribuintes', async () => {
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce({ ...inReviewRevision, yieldWeight: 4 })
          .mockResolvedValueOnce({ ...inReviewRevision, yieldWeight: 4 });

        await expect(
          service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1'),
        ).rejects.toThrow(/excede o total de PC dos itens contribuintes/);

        expect(
          mockPrisma.technicalSheetRevision.updateMany,
        ).not.toHaveBeenCalled();
        expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
        expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      });

      it('aceita rendimento igual ao total de PC dos contribuintes', async () => {
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(inReviewRevision)
          .mockResolvedValueOnce(inReviewRevision)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalled();
      });

      it('não bloqueia quando não há item contribuinte com PC calculável', async () => {
        const onlyAuxiliary = {
          ...inReviewRevision,
          yieldWeight: 1,
          standardPortion: 100,
          portionUnit: Unit.G,
          items: [
            {
              ...plItemFixture,
              base: MeasurementBase.DIRECT,
              quantity: 1,
              unit: Unit.L,
              yieldRole: YieldRole.AUXILIARY,
              fc: null,
              fco: null,
              ingredient: {
                ...plIngredient,
                id: 'ing-water',
                name: 'Água',
                unit: Unit.L,
                costPrice: 0,
              },
            },
          ],
        };
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(onlyAuxiliary)
          .mockResolvedValueOnce(onlyAuxiliary)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              status: RevisionStatus.APPROVED,
            }),
          }),
        );
      });

      it('não bloqueia em modo COMPONENT pois o rendimento é derivado', async () => {
        const componentRevision = {
          ...inReviewRevision,
          yieldMode: YieldMode.COMPONENT,
          yieldWeight: null,
          standardPortion: 100,
          portionUnit: Unit.G,
          items: [
            {
              ...pbItemFixture,
              base: MeasurementBase.PL,
              quantity: 1,
              fc: 1,
              fco: 2.8,
            },
          ],
        };
        mockPrisma.technicalSheetRevision.findFirst
          .mockResolvedValueOnce(componentRevision)
          .mockResolvedValueOnce(componentRevision)
          .mockResolvedValueOnce(approvedRevision);
        mockPrisma.technicalSheetRevision.update.mockResolvedValue(
          approvedRevision,
        );

        await service.approveRevision('sheet-1', 'rev-2', 'user-9', 'rest-1');

        expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalled();
      });
    });

    it('mantém a imutabilidade: PATCH em revisão APPROVED continua 409', async () => {
      mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
        approvedRevision,
      );

      await expect(
        service.updateRevision(
          'sheet-1',
          'rev-2',
          { notes: 'Edição após aprovação' },
          'rest-1',
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.sheetItem.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalled();
    });
  });
});
