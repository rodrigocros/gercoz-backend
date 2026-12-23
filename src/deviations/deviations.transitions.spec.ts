import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma.service';
import { DeviationsService } from './deviations.service';
import { StockService } from '../stock/stock.service';

import { baseDeviation } from './deviations.fixtures';

const mockStock = { debit: jest.fn(), adjust: jest.fn() };

const mockPrisma = {
  deviation: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  deviationEvent: { create: jest.fn() },
  productionOrder: { findFirst: jest.fn() },
  $transaction: jest.fn((callback) => callback(mockPrisma)),
};

const dtoFor = (action: 'contain' | 'treat' | 'verify' | 'reopen', version = 1) => {
  switch (action) {
    case 'contain':
      return { action, version, containment: 'Produto isolado' } as const;
    case 'treat':
      return { action, version, cause: 'Termostato', correctiveAction: 'Trocar sensor' } as const;
    case 'verify':
      return { action, version } as const;
    case 'reopen':
      return {
        action,
        version,
        newDueAt: '2027-01-10T18:00:00.000Z',
        notes: 'Reincidiu',
      } as const;
  }
};

describe('DeviationsService — transições de estado', () => {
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

  const mockTransition = (from: string, to: string) => {
    mockPrisma.deviation.findFirst
      .mockResolvedValueOnce({ ...baseDeviation, status: from })
      .mockResolvedValue({ ...baseDeviation, status: to });
    mockPrisma.deviation.update.mockResolvedValue({
      ...baseDeviation,
      status: to,
    });
    mockPrisma.deviationEvent.create.mockResolvedValue({});
  };

  it.each([
    ['OPEN', 'contain', 'CONTAINED'],
    ['CONTAINED', 'treat', 'IN_TREATMENT'],
    ['IN_TREATMENT', 'treat', 'IN_TREATMENT'],
    ['IN_TREATMENT', 'verify', 'IN_VERIFICATION'],
    ['CLOSED', 'reopen', 'IN_TREATMENT'],
  ] as const)('%s + %s → %s', async (from, action, to) => {
    mockTransition(from, to);

    await service.transition('dev-1', dtoFor(action), 'user-1', 'rest-1');

    expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: to, version: { increment: 1 } }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: from,
        toStatus: to,
        userId: 'user-1',
      }),
    });
  });

  it.each([
    ['OPEN', 'treat'],
    ['OPEN', 'verify'],
    ['OPEN', 'reopen'],
    ['CONTAINED', 'contain'],
    ['IN_VERIFICATION', 'contain'],
    ['CLOSED', 'verify'],
  ] as const)('%s não aceita %s → 409', async (from, action) => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: from,
    });

    await expect(
      service.transition('dev-1', dtoFor(action), 'user-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('contain sem contenção → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'OPEN',
    });

    await expect(
      service.transition(
        'dev-1',
        { action: 'contain', version: 1, containment: '   ' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe a contenção'));
  });

  it('treat sem causa → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_TREATMENT',
    });

    await expect(
      service.transition(
        'dev-1',
        { action: 'treat', version: 1, cause: '', correctiveAction: 'Trocar sensor' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe a causa'));
  });

  it('treat sem ação corretiva → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_TREATMENT',
    });

    await expect(
      service.transition(
        'dev-1',
        { action: 'treat', version: 1, cause: 'Termostato', correctiveAction: ' ' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe a ação corretiva'));
  });

  it('reopen sem novo prazo → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'CLOSED',
    });

    await expect(
      service.transition(
        'dev-1',
        { action: 'reopen', version: 1, notes: 'Reincidiu' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe um novo prazo'));
  });

  it('reopen com prazo no passado → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'CLOSED',
    });

    await expect(
      service.transition(
        'dev-1',
        {
          action: 'reopen',
          version: 1,
          newDueAt: '2020-01-01T00:00:00.000Z',
          notes: 'Reincidiu',
        },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe um novo prazo futuro'));
  });

  it('reopen sem justificativa → 400', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'CLOSED',
    });

    await expect(
      service.transition(
        'dev-1',
        {
          action: 'reopen',
          version: 1,
          newDueAt: '2027-01-10T18:00:00.000Z',
          notes: '  ',
        },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(
      new BadRequestException('Informe a justificativa da reabertura'),
    );
  });

  it('reopen grava reopenedAt e preserva a verificação', async () => {
    const verifiedAt = new Date('2026-12-20T10:00:00Z');
    const closed = {
      ...baseDeviation,
      status: 'CLOSED',
      verificationPassed: true,
      verifiedAt,
    };
    mockPrisma.deviation.findFirst
      .mockResolvedValueOnce(closed)
      .mockResolvedValue({ ...closed, status: 'IN_TREATMENT' });
    mockPrisma.deviation.update.mockResolvedValue({
      ...closed,
      status: 'IN_TREATMENT',
    });
    mockPrisma.deviationEvent.create.mockResolvedValue({});

    const result = await service.transition(
      'dev-1',
      dtoFor('reopen'),
      'user-1',
      'rest-1',
    );

    const updateArg = mockPrisma.deviation.update.mock.calls[0][0];
    expect(updateArg.data.reopenedAt).toBeInstanceOf(Date);
    expect(updateArg.data.newDueAt).toEqual(
      new Date('2027-01-10T18:00:00.000Z'),
    );
    expect(updateArg.data.status).toBe('IN_TREATMENT');
    expect(result.verificationPassed).toBe(true);
    expect(result.verifiedAt).toEqual(verifiedAt);
  });

  it('versão divergente → 409 "Desvio alterado por outro usuário"', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'OPEN',
      version: 3,
    });

    await expect(
      service.transition('dev-1', dtoFor('contain', 2), 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Desvio alterado por outro usuário'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('notas opcionais vão para o evento', async () => {
    mockTransition('OPEN', 'CONTAINED');

    await service.transition(
      'dev-1',
      { ...dtoFor('contain'), notes: 'Produto isolado' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ notes: 'Produto isolado' }),
    });
  });
});
