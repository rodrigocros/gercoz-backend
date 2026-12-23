import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma.service';
import { DeviationsService } from './deviations.service';
import { StockService } from '../stock/stock.service';

import { baseDeviation } from './deviations.fixtures';

const mockPrisma = {
  deviation: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  deviationEvent: { create: jest.fn() },
  productionOrder: { findFirst: jest.fn() },
  ingredient: { findFirst: jest.fn() },
  $transaction: jest.fn((callback) => callback(mockPrisma)),
};
const mockStock = { debit: jest.fn() };

const createDto = {
  requirement: 'Temperatura da câmara',
  severity: 'HIGH' as const,
  description: 'Câmara acima de 8 °C',
  responsible: 'Ana',
  dueAt: '2026-12-20T18:00:00.000Z',
};

describe('DeviationsService — criação e leitura', () => {
  let service: DeviationsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        DeviationsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(DeviationsService);
    mockPrisma.$transaction.mockImplementation((callback) =>
      callback(mockPrisma),
    );
  });

  it('cria desvio sem lote com evento null → OPEN', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([]);
    mockPrisma.deviation.create.mockResolvedValue({ id: 'dev-1' });
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      events: [
        {
          id: 'evt-1',
          deviationId: 'dev-1',
          fromStatus: null,
          toStatus: 'OPEN',
          userId: 'user-1',
          at: new Date('2026-12-14T10:00:00Z'),
          notes: null,
          user: { name: 'Carlos' },
        },
      ],
    });

    const result = await service.create(createDto, 'user-1', 'rest-1');

    expect(mockPrisma.deviation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code: 'DV-2026-0001',
          status: 'OPEN',
          createdBy: 'user-1',
          restaurantId: 'rest-1',
          orderId: null,
        }),
      }),
    );
    expect(mockPrisma.deviation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ restaurantId: 'rest-1' }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: {
        deviationId: 'dev-1',
        fromStatus: null,
        toStatus: 'OPEN',
        userId: 'user-1',
      },
    });
    expect(result.id).toBe('dev-1');
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      fromStatus: null,
      toStatus: 'OPEN',
      userId: 'user-1',
      userName: 'Carlos',
    });
  });

  it('vincula insumo opcional validando o restaurante', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([]);
    mockPrisma.deviation.create.mockResolvedValue({ id: 'dev-1' });
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      ingredientId: 'ing-1',
      ingredient: { id: 'ing-1', name: 'Arroz', unit: 'KG' },
      events: [],
    });

    const result = await service.create(
      { ...createDto, ingredientId: 'ing-1' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith({
      where: { id: 'ing-1', restaurantId: 'rest-1' },
      select: { id: true },
    });
    expect(mockPrisma.deviation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ingredientId: 'ing-1' }),
      }),
    );
    expect(result.ingredient).toEqual({
      id: 'ing-1',
      name: 'Arroz',
      unit: 'KG',
    });
  });

  it('recusa insumo de outro restaurante', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        { ...createDto, ingredientId: 'ing-x' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new NotFoundException('Insumo não encontrado'));
  });

  it('recusa quantidade impactada sem unidade', async () => {
    await expect(
      service.create(
        { ...createDto, impactedQuantity: 2.5 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe a unidade da quantidade impactada'));
    expect(mockPrisma.deviation.create).not.toHaveBeenCalled();
  });

  it('recusa lote de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    await expect(
      service.create({ ...createDto, orderId: 'order-x' }, 'user-1', 'rest-1'),
    ).rejects.toThrow(new NotFoundException('Lote não encontrado'));
  });

  it('tenta outro código quando o create colide (P2002)', async () => {
    mockPrisma.deviation.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ code: 'DV-2026-0001' }]);
    mockPrisma.deviation.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockResolvedValueOnce({ id: 'dev-2' });
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      id: 'dev-2',
      code: 'DV-2026-0002',
    });

    await service.create(createDto, 'user-1', 'rest-1');

    expect(mockPrisma.deviation.create).toHaveBeenCalledTimes(2);
    expect(mockPrisma.deviation.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'DV-2026-0002' }),
      }),
    );
  });

  it('lista filtrando por estado, gravidade e lote', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([
      { ...baseDeviation, events: undefined },
    ]);

    await service.list(
      { status: 'OPEN', severity: 'HIGH', orderId: 'order-1' },
      'rest-1',
    );

    expect(mockPrisma.deviation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          restaurantId: 'rest-1',
          status: 'OPEN',
          severity: 'HIGH',
          orderId: 'order-1',
        },
        orderBy: { openedAt: 'desc' },
      }),
    );
  });

  it('devolve dueAt e newDueAt no resumo', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([
      {
        ...baseDeviation,
        dueAt: new Date('2026-12-20T18:00:00Z'),
        newDueAt: new Date('2026-12-30T18:00:00Z'),
        events: undefined,
      },
    ]);

    const [summary] = await service.list({}, 'rest-1');

    expect(summary.dueAt).toEqual(new Date('2026-12-20T18:00:00Z'));
    expect(summary.newDueAt).toEqual(new Date('2026-12-30T18:00:00Z'));
  });

  it('detalhe de outro restaurante → 404', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue(null);
    await expect(service.findOne('dev-1', 'rest-2')).rejects.toThrow(
      new NotFoundException('Desvio não encontrado'),
    );
  });

  it('esgota as 5 tentativas e conflita quando o código colide sempre', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([
      { code: 'DV-2026-0001' },
    ]);
    mockPrisma.deviation.create.mockRejectedValue({ code: 'P2002' });

    await expect(service.create(createDto, 'user-1', 'rest-1')).rejects.toThrow(
      new ConflictException('Não foi possível gerar o código do desvio'),
    );

    expect(mockPrisma.deviation.create).toHaveBeenCalledTimes(5);
  });

  it('mapeia nome do usuário e preserva a ordem dos eventos no detalhe', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      events: [
        {
          id: 'evt-1',
          deviationId: 'dev-1',
          fromStatus: null,
          toStatus: 'OPEN',
          userId: 'user-1',
          at: new Date('2026-12-14T10:00:00Z'),
          notes: null,
          user: { name: 'Carlos' },
        },
        {
          id: 'evt-2',
          deviationId: 'dev-1',
          fromStatus: 'OPEN',
          toStatus: 'CONTAINED',
          userId: 'user-2',
          at: new Date('2026-12-14T11:00:00Z'),
          notes: 'contido',
          user: { name: 'Beatriz' },
        },
      ],
    });

    const detail = await service.findOne('dev-1', 'rest-1');

    expect(detail.events.map((event) => event.userName)).toEqual([
      'Carlos',
      'Beatriz',
    ]);
    expect(detail.events[0]).toMatchObject({
      fromStatus: null,
      toStatus: 'OPEN',
      userId: 'user-1',
      userName: 'Carlos',
    });
    expect(detail.events[1]).toMatchObject({
      fromStatus: 'OPEN',
      toStatus: 'CONTAINED',
      userId: 'user-2',
      userName: 'Beatriz',
    });
  });
});

describe('DeviationsService — movimentação vinculada', () => {
  let service: DeviationsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        DeviationsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StockService, useValue: mockStock },
      ],
    }).compile();
    service = module.get(DeviationsService);
    mockPrisma.$transaction.mockImplementation((callback) =>
      callback(mockPrisma),
    );
    mockStock.debit.mockResolvedValue({
      id: 'mov-1',
      type: 'LOSS',
      quantity: 2,
    });
  });

  it('gera baixa LOSS vinculada ao desvio e insumo', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      id: 'dev-1',
      code: 'DV-2026-0001',
      ingredientId: 'ing-1',
      ingredient: { id: 'ing-1', name: 'Arroz', unit: 'KG' },
    });

    const result = await service.generateStockMovement(
      'dev-1',
      { type: 'LOSS', quantity: 2 },
      'user-1',
      'rest-1',
    );

    expect(mockStock.debit).toHaveBeenCalledWith(mockPrisma, {
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      quantity: 2,
      type: 'LOSS',
      createdBy: 'user-1',
      notes: 'Desvio DV-2026-0001',
      deviationId: 'dev-1',
    });
    expect(result).toEqual({ id: 'mov-1', type: 'LOSS', quantity: 2 });
  });

  it('gera ADJUSTMENT com observação informada', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      id: 'dev-1',
      code: 'DV-2026-0001',
      ingredientId: 'ing-1',
      ingredient: { id: 'ing-1', name: 'Arroz', unit: 'KG' },
    });

    await service.generateStockMovement(
      'dev-1',
      { type: 'ADJUSTMENT', quantity: 1.5, notes: 'Ajuste por desvio' },
      'user-1',
      'rest-1',
    );

    expect(mockStock.debit).toHaveBeenCalledWith(
      mockPrisma,
      expect.objectContaining({
        type: 'ADJUSTMENT',
        notes: 'Ajuste por desvio',
        quantity: 1.5,
      }),
    );
  });

  it('recusa desvio sem insumo vinculado', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      id: 'dev-1',
      code: 'DV-2026-0001',
      ingredientId: null,
      ingredient: null,
    });

    await expect(
      service.generateStockMovement(
        'dev-1',
        { type: 'LOSS', quantity: 1 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow('Desvio não possui insumo vinculado');
    expect(mockStock.debit).not.toHaveBeenCalled();
  });
});
