import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma.service';
import { DeviationsService } from './deviations.service';

const baseDeviation = {
  id: 'dev-1',
  restaurantId: 'rest-1',
  orderId: null,
  code: 'DV-2026-0001',
  openedAt: new Date('2026-12-14T10:00:00Z'),
  originStep: null,
  requirement: 'Temperatura da câmara',
  severity: 'HIGH',
  impactedQuantity: null,
  impactedUnit: null,
  description: 'Câmara acima de 8 °C',
  containment: null,
  cause: null,
  correctiveAction: null,
  disposition: null,
  responsible: 'Ana',
  dueAt: new Date('2026-12-20T18:00:00Z'),
  status: 'IN_VERIFICATION',
  verificationMethod: null,
  verificationResult: null,
  verificationPassed: null,
  evidence: null,
  verifiedBy: null,
  verifiedAt: null,
  closedAt: null,
  reopenedAt: null,
  newDueAt: null,
  version: 1,
  createdBy: 'user-1',
  createdAt: new Date('2026-12-14T10:00:00Z'),
  updatedAt: new Date('2026-12-14T10:00:00Z'),
  order: null,
  events: [],
};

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

const verifyDto = {
  version: 1,
  verificationMethod: 'Termômetro calibrado',
  verificationResult: '4 °C em três medições',
  evidence: 'FOTO-1234',
  verificationPassed: true,
};

describe('DeviationsService — verificação de eficácia e encerramento', () => {
  let service: DeviationsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        DeviationsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(DeviationsService);
    mockPrisma.$transaction.mockImplementation((callback) =>
      callback(mockPrisma),
    );
  });

  const mockFind = (
    overrides: Record<string, unknown>,
    finalOverrides?: Record<string, unknown>,
  ) => {
    mockPrisma.deviation.findFirst
      .mockResolvedValueOnce({ ...baseDeviation, ...overrides })
      .mockResolvedValue({
        ...baseDeviation,
        ...(finalOverrides ?? overrides),
      });
    mockPrisma.deviation.update.mockResolvedValue({
      ...baseDeviation,
      ...(finalOverrides ?? overrides),
    });
    mockPrisma.deviationEvent.create.mockResolvedValue({});
  };

  it('verificação aprovada grava campos e não cria evento', async () => {
    mockFind(
      { status: 'IN_VERIFICATION' },
      { status: 'IN_VERIFICATION', verificationPassed: true },
    );

    await service.verify('dev-1', verifyDto, 'user-2', 'rest-1');

    expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          verificationPassed: true,
          verifiedBy: 'user-2',
          verifiedAt: expect.any(Date),
          status: 'IN_VERIFICATION',
          version: { increment: 1 },
        }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).not.toHaveBeenCalled();
  });

  it('verificação reprovada volta para IN_TREATMENT com evento', async () => {
    mockFind(
      { status: 'IN_VERIFICATION' },
      { status: 'IN_TREATMENT', verificationPassed: false },
    );

    await service.verify(
      'dev-1',
      { ...verifyDto, verificationPassed: false },
      'user-2',
      'rest-1',
    );

    expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'IN_TREATMENT' }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: 'IN_VERIFICATION',
        toStatus: 'IN_TREATMENT',
      }),
    });
  });

  it('verificar fora de IN_VERIFICATION → 409', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_TREATMENT',
    });

    await expect(
      service.verify('dev-1', verifyDto, 'user-2', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Só é possível verificar um desvio em verificação'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('encerrar sem eficácia aprovada → 409', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_VERIFICATION',
      verificationPassed: false,
    });

    await expect(
      service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Encerramento exige verificação aprovada'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('encerrar com aprovação anterior à reabertura → 409', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_VERIFICATION',
      verificationPassed: true,
      reopenedAt: new Date('2026-12-16T10:00:00Z'),
      verifiedAt: new Date('2026-12-15T10:00:00Z'),
    });

    await expect(
      service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Encerramento exige verificação após a reabertura'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('encerra com aprovação posterior à reabertura', async () => {
    mockFind(
      {
        status: 'IN_VERIFICATION',
        verificationPassed: true,
        reopenedAt: new Date('2026-12-16T10:00:00Z'),
        verifiedAt: new Date('2026-12-17T10:00:00Z'),
      },
      { status: 'CLOSED' },
    );

    await service.close(
      'dev-1',
      { version: 1, disposition: 'Descartado' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'CLOSED',
          disposition: 'Descartado',
          closedAt: expect.any(Date),
          version: { increment: 1 },
        }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: 'IN_VERIFICATION',
        toStatus: 'CLOSED',
      }),
    });
  });

  it.each([
    ['verifiedAt igual à reopenedAt', new Date('2026-12-16T10:00:00Z')],
    ['verifiedAt nulo com reopenedAt', null],
  ] as const)('encerrar com %s → 409', async (_label, verifiedAt) => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_VERIFICATION',
      verificationPassed: true,
      reopenedAt: new Date('2026-12-16T10:00:00Z'),
      verifiedAt,
    });

    await expect(
      service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Encerramento exige verificação após a reabertura'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('verificação reprovada com notas grava notas no evento', async () => {
    mockFind(
      { status: 'IN_VERIFICATION' },
      { status: 'IN_TREATMENT', verificationPassed: false },
    );

    await service.verify(
      'dev-1',
      {
        ...verifyDto,
        verificationPassed: false,
        notes: 'Ainda fora do limite',
      },
      'user-2',
      'rest-1',
    );

    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ notes: 'Ainda fora do limite' }),
    });
  });

  it.each([
    ['verificationMethod', 'Informe o método de verificação'],
    ['verificationResult', 'Informe o resultado da verificação'],
    ['evidence', 'Informe a evidência'],
  ] as const)('verify com %s em branco → 400', async (field, message) => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_VERIFICATION',
    });

    await expect(
      service.verify(
        'dev-1',
        { ...verifyDto, [field]: '   ' },
        'user-2',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException(message));
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('versão divergente no verify e no close → 409', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      status: 'IN_VERIFICATION',
      version: 3,
    });

    await expect(
      service.verify('dev-1', verifyDto, 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Desvio alterado por outro usuário'),
    );
    await expect(
      service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(
      new ConflictException('Desvio alterado por outro usuário'),
    );
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });

  it('tenant: verify/close de outro restaurante → 404', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue(null);

    await expect(
      service.verify('dev-1', verifyDto, 'user-1', 'rest-1'),
    ).rejects.toThrow(new NotFoundException('Desvio não encontrado'));
    await expect(
      service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(new NotFoundException('Desvio não encontrado'));
    expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
  });
});
