import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LeftoverPolicy,
  MeasurementBase,
  Prisma,
  RevisionStatus,
  SheetItemKind,
  Unit,
  YieldMode,
  YieldRole,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CalculationError, dimensionOf } from './calculation/units';
import { buildRevisionCsv, CsvRevision } from './csv';
import { CalculateDto } from './dto/calculate.dto';
import { CreateRevisionDto } from './dto/create-revision.dto';
import { CreateTechnicalSheetDto } from './dto/create-technical-sheet.dto';
import { RevisionContentDto, SheetItemDto } from './dto/revision-content.dto';
import { UpdateRevisionDto } from './dto/update-revision.dto';
import { UpdateTechnicalSheetDto } from './dto/update-technical-sheet.dto';
import { computeTotals } from './technical-sheets.totals';
import {
  ApprovedRevisionSummary,
  SheetTotals,
  TargetOverride,
  TotalsItem,
  TotalsRevision,
} from './technical-sheets.types';

type DecimalValue = Prisma.Decimal | number | null;

interface TotalsSourceItem {
  kind: SheetItemKind;
  base: MeasurementBase;
  quantity: Prisma.Decimal | number;
  unit: Unit;
  fc: DecimalValue;
  fco: DecimalValue;
  yieldRole?: YieldRole | null;
  ingredientId: string | null;
  subrecipeRevisionId: string | null;
  ingredient?: {
    id: string;
    name: string;
    unit: Unit;
    costPrice: DecimalValue;
    supplier?: { name: string } | null;
  } | null;
}

interface TotalsSourceRevision {
  yieldWeight: DecimalValue;
  yieldUnit: Unit;
  yieldMode?: YieldMode | null;
  standardPortion: DecimalValue;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  packagingCost: DecimalValue;
  otherCosts: DecimalValue;
  items: TotalsSourceItem[];
}

type TotalsDb = Pick<Prisma.TransactionClient, 'technicalSheetRevision'>;

interface CsvSourceRevision {
  sheet: { code: string; name: string };
  revisionNumber: number;
  status: string;
  approvedAt: Date | null;
  createdAt: Date;
  yieldWeight: DecimalValue;
  yieldUnit: Unit;
  yieldMode?: YieldMode | null;
  standardPortion: DecimalValue;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  items: Array<{
    sortOrder: number;
    kind: SheetItemKind;
    base: MeasurementBase;
    quantity: Prisma.Decimal | number;
    unit: Unit;
    yieldRole?: YieldRole | null;
    fc: DecimalValue;
    fco: DecimalValue;
    ingredient?: { name: string } | null;
    subrecipeRevision?: { sheet: { name: string } } | null;
  }>;
  steps: Array<{
    sortOrder: number;
    procedure: string;
    parameter: string | null;
    controlPoint: string | null;
    criterion: string | null;
  }>;
  allergens: Array<{ name: string; crossContaminationRisk: boolean }>;
}

@Injectable()
export class TechnicalSheetsService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly revisionDetailInclude = {
    items: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
        ingredient: true,
        subrecipeRevision: {
          include: { sheet: { select: { id: true, code: true, name: true } } },
        },
        factor: true,
        fcoFactor: true,
      },
    },
    steps: { orderBy: { sortOrder: 'asc' as const } },
    allergens: true,
  };

  private readonly totalsRevisionInclude = {
    items: {
      orderBy: { sortOrder: 'asc' as const },
      include: {
        ingredient: {
          include: { supplier: { select: { name: true } } },
        },
      },
    },
  };

  async findAll(
    query: { isActive?: boolean; name?: string },
    restaurantId: string,
  ) {
    const sheets = await this.prisma.technicalSheet.findMany({
      where: {
        restaurantId,
        archivedAt: null,
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.name
          ? { name: { contains: query.name, mode: 'insensitive' } }
          : {}),
      },
      orderBy: { name: 'asc' },
      include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } },
    });

    return sheets.map(({ revisions, ...sheet }) => ({
      ...sheet,
      latestRevision: revisions[0] ?? null,
    }));
  }

  async findOne(id: string, restaurantId: string) {
    const sheet = await this.prisma.technicalSheet.findFirst({
      where: { id, restaurantId },
      include: {
        revisions: {
          orderBy: { revisionNumber: 'desc' },
          include: this.revisionDetailInclude,
        },
        product: true,
      },
    });
    if (!sheet) throw new NotFoundException(`Technical sheet ${id} not found`);
    return sheet;
  }

  async findApprovedRevisions(
    restaurantId: string,
  ): Promise<ApprovedRevisionSummary[]> {
    const revisions = await this.prisma.technicalSheetRevision.findMany({
      where: {
        status: RevisionStatus.APPROVED,
        supersededAt: null,
        sheet: { restaurantId, archivedAt: null },
      },
      select: {
        id: true,
        revisionNumber: true,
        sheetId: true,
        sheet: { select: { id: true, code: true, name: true } },
        yieldWeight: true,
        yieldUnit: true,
        yieldMode: true,
        standardPortion: true,
        portionUnit: true,
        plannedPortions: true,
        leftoverPolicy: true,
        approvedAt: true,
      },
      orderBy: [{ sheet: { name: 'asc' } }, { revisionNumber: 'desc' }],
    });

    return revisions.map((revision) => ({
      ...revision,
      yieldWeight: this.numberOrNull(revision.yieldWeight),
      standardPortion: this.numberOrNull(revision.standardPortion),
    }));
  }

  async create(
    dto: CreateTechnicalSheetDto,
    userId: string,
    restaurantId: string,
  ) {
    const { revision, ...sheetData } = dto;

    return this.prisma.$transaction(async (tx) => {
      const duplicate = await tx.technicalSheet.findFirst({
        where: { restaurantId, code: dto.code },
      });
      if (duplicate)
        throw new ConflictException('Já existe uma ficha com este código');

      const productId = dto.productId?.trim() || null;
      if (productId) {
        const product = await tx.product.findFirst({
          where: { id: productId, restaurantId },
        });
        if (!product) throw new NotFoundException('Produto não encontrado');
      }

      const sheet = await tx.technicalSheet.create({
        data: {
          ...sheetData,
          productId,
          restaurantId,
          revisions: {
            create: {
              revisionNumber: 1,
              status: RevisionStatus.DRAFT,
              createdBy: userId,
            },
          },
        },
        include: { revisions: true },
      });

      await this.replaceRevisionContent(
        tx,
        sheet.revisions[0].id,
        revision ?? {},
        restaurantId,
      );

      return tx.technicalSheet.findFirst({
        where: { id: sheet.id, restaurantId },
        include: {
          revisions: { orderBy: { revisionNumber: 'desc' } },
          product: true,
        },
      });
    });
  }

  async update(id: string, dto: UpdateTechnicalSheetDto, restaurantId: string) {
    const data: Prisma.TechnicalSheetUncheckedUpdateInput = { ...dto };

    if ('productId' in dto) {
      const productId = dto.productId?.trim() || null;
      if (productId) {
        const product = await this.prisma.product.findFirst({
          where: { id: productId, restaurantId },
        });
        if (!product) throw new NotFoundException('Produto não encontrado');
      }
      data.productId = productId;
    }

    if (dto.code) {
      const duplicate = await this.prisma.technicalSheet.findFirst({
        where: { restaurantId, code: dto.code, id: { not: id } },
      });
      if (duplicate)
        throw new ConflictException('Já existe uma ficha com este código');
    }

    const result = await this.prisma.technicalSheet.updateMany({
      where: { id, restaurantId },
      data,
    });
    if (result.count === 0)
      throw new NotFoundException(`Technical sheet ${id} not found`);

    return this.findOne(id, restaurantId);
  }

  async deactivate(id: string, restaurantId: string) {
    const result = await this.prisma.technicalSheet.updateMany({
      where: { id, restaurantId },
      data: { isActive: false },
    });
    if (result.count === 0)
      throw new NotFoundException(`Technical sheet ${id} not found`);
  }

  async listRevisions(sheetId: string, restaurantId: string) {
    const sheet = await this.prisma.technicalSheet.findFirst({
      where: { id: sheetId, restaurantId },
      select: { id: true },
    });
    if (!sheet)
      throw new NotFoundException(`Technical sheet ${sheetId} not found`);

    return this.prisma.technicalSheetRevision.findMany({
      where: { sheetId },
      orderBy: { revisionNumber: 'desc' },
    });
  }

  async createRevision(
    sheetId: string,
    dto: CreateRevisionDto,
    userId: string,
    restaurantId: string,
  ) {
    const revision = await this.prisma.$transaction(async (tx) => {
      const sheet = await tx.technicalSheet.findFirst({
        where: { id: sheetId, restaurantId },
        select: { id: true },
      });
      if (!sheet)
        throw new NotFoundException(`Technical sheet ${sheetId} not found`);

      const source = await tx.technicalSheetRevision.findFirst({
        where: { sheetId, status: RevisionStatus.APPROVED },
        orderBy: { revisionNumber: 'desc' },
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          steps: { orderBy: { sortOrder: 'asc' } },
          allergens: true,
        },
      });
      if (!source)
        throw new ConflictException('Não há revisão aprovada para copiar');

      // Numeração monotônica por ficha: um rascunho abandonado (ou já criado)
      // não pode fazer o próximo POST colidir com @@unique([sheetId, revisionNumber]).
      const numbering = await tx.technicalSheetRevision.aggregate({
        where: { sheetId },
        _max: { revisionNumber: true },
      });
      const nextRevisionNumber =
        (numbering._max.revisionNumber ?? source.revisionNumber) + 1;

      const created = await tx.technicalSheetRevision.create({
        data: {
          sheetId,
          revisionNumber: nextRevisionNumber,
          status: RevisionStatus.DRAFT,
          createdBy: userId,
          yieldWeight: source.yieldWeight,
          yieldUnit: source.yieldUnit,
          yieldMode: source.yieldMode,
          standardPortion: source.standardPortion,
          portionUnit: source.portionUnit,
          plannedPortions: source.plannedPortions,
          leftoverPolicy: source.leftoverPolicy,
          packagingCost: source.packagingCost,
          otherCosts: source.otherCosts,
          changeReason: source.changeReason,
          notes: source.notes,
          items: {
            create: source.items.map((item) => ({
              sortOrder: item.sortOrder,
              kind: item.kind,
              ingredientId: item.ingredientId,
              subrecipeRevisionId: item.subrecipeRevisionId,
              base: item.base,
              quantity: item.quantity,
              unit: item.unit,
              yieldRole: item.yieldRole,
              fc: item.fc,
              fco: item.fco,
              factorId: item.factorId,
              fcoFactorId: item.fcoFactorId,
              factorSource: item.factorSource,
              notes: item.notes,
            })),
          },
          steps: {
            create: source.steps.map((step) => ({
              sortOrder: step.sortOrder,
              procedure: step.procedure,
              parameter: step.parameter,
              controlPoint: step.controlPoint,
              criterion: step.criterion,
              responsible: step.responsible,
              equipment: step.equipment,
              notes: step.notes,
            })),
          },
          allergens: {
            create: source.allergens.map((allergen) => ({
              name: allergen.name,
              sourceItemId: allergen.sourceItemId,
              crossContaminationRisk: allergen.crossContaminationRisk,
              notes: allergen.notes,
            })),
          },
        },
      });

      await this.replaceRevisionContent(tx, created.id, dto, restaurantId);

      return tx.technicalSheetRevision.findFirst({
        where: { id: created.id, sheetId, sheet: { restaurantId } },
        include: this.revisionDetailInclude,
      });
    });
    return this.attachTotals(revision, restaurantId);
  }

  async getRevision(sheetId: string, revisionId: string, restaurantId: string) {
    const revision = await this.prisma.technicalSheetRevision.findFirst({
      where: { id: revisionId, sheetId, sheet: { restaurantId } },
      include: this.revisionDetailInclude,
    });
    if (!revision)
      throw new NotFoundException(`Revision ${revisionId} not found`);

    return revision;
  }

  async calculate(
    dto: CalculateDto,
    restaurantId: string,
  ): Promise<SheetTotals> {
    if (Boolean(dto.revisionId) === Boolean(dto.revision)) {
      throw new BadRequestException(
        'Informe revisionId ou revision, mas não ambos',
      );
    }

    if (dto.plannedPortions !== undefined && dto.plannedWeight !== undefined) {
      throw new BadRequestException('Informe porções ou peso, mas não ambos');
    }

    try {
      const totalsRevision = dto.revisionId
        ? await this.loadTotalsRevision(dto.revisionId, restaurantId)
        : await this.totalsFromContent(dto.revision, restaurantId);

      return computeTotals(totalsRevision, {
        plannedPortions: dto.plannedPortions,
        plannedWeight: dto.plannedWeight,
      });
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  /**
   * Prévia de uma revisão persistida com meta opcional. Usada pela produção
   * para criar/replanejar lotes com o mesmo motor da ficha.
   */
  async calculateRevisionTotals(
    revisionId: string,
    restaurantId: string,
    target?: TargetOverride,
  ): Promise<SheetTotals> {
    try {
      const totalsRevision = await this.loadTotalsRevision(
        revisionId,
        restaurantId,
      );
      return computeTotals(totalsRevision, target);
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  async exportCsv(
    sheetId: string,
    revisionId: string,
    restaurantId: string,
  ): Promise<string> {
    const revision = await this.prisma.technicalSheetRevision.findFirst({
      where: { id: revisionId, sheetId, sheet: { restaurantId } },
      include: {
        ...this.revisionDetailInclude,
        items: {
          ...this.revisionDetailInclude.items,
          include: {
            ...this.revisionDetailInclude.items.include,
            ingredient: {
              include: { supplier: { select: { name: true } } },
            },
          },
        },
        sheet: { select: { code: true, name: true } },
      },
    });
    if (!revision)
      throw new NotFoundException(`Revision ${revisionId} not found`);

    try {
      const totalsRevision = await this.toTotalsRevision(
        revision,
        restaurantId,
        new Set([revision.id]),
        0,
      );

      return buildRevisionCsv(
        this.toCsvRevision(revision),
        computeTotals(totalsRevision),
      );
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  async updateRevision(
    sheetId: string,
    revisionId: string,
    dto: UpdateRevisionDto,
    restaurantId: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const revision = await tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
      });
      if (!revision)
        throw new NotFoundException(`Revision ${revisionId} not found`);
      if (revision.status !== RevisionStatus.DRAFT)
        throw new ConflictException(
          'Apenas revisões em rascunho podem ser editadas',
        );

      await this.replaceRevisionContent(tx, revisionId, dto, restaurantId);

      return tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
        include: this.revisionDetailInclude,
      });
    });
    return this.attachTotals(updated, restaurantId);
  }

  async submitRevision(
    sheetId: string,
    revisionId: string,
    restaurantId: string,
  ) {
    const submitted = await this.prisma.$transaction(async (tx) => {
      const revision = await tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
      });
      if (!revision)
        throw new NotFoundException(`Revision ${revisionId} not found`);
      if (revision.status !== RevisionStatus.DRAFT)
        throw new ConflictException(
          'Apenas revisões em rascunho podem ser enviadas para revisão',
        );

      await tx.technicalSheetRevision.update({
        where: { id: revisionId },
        data: { status: RevisionStatus.IN_REVIEW },
      });

      return tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
        include: this.revisionDetailInclude,
      });
    });
    return this.attachTotals(submitted, restaurantId);
  }

  async approveRevision(
    sheetId: string,
    revisionId: string,
    userId: string,
    restaurantId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Serializa aprovações concorrentes da mesma ficha: o lock na linha pai
      // faz a segunda transação esperar e reler o estado já confirmado, de modo
      // que nunca existam duas revisões aprovadas vigentes ao mesmo tempo.
      await tx.$queryRaw`SELECT id FROM "TechnicalSheet" WHERE id = ${sheetId} FOR UPDATE`;

      const revision = await tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
        include: { items: true },
      });
      if (!revision)
        throw new NotFoundException(`Revision ${revisionId} not found`);
      if (revision.status !== RevisionStatus.IN_REVIEW)
        throw new ConflictException(
          'Apenas revisões enviadas para revisão podem ser aprovadas',
        );

      this.assertApprovable(revision);
      await this.assertNoCycles(revisionId, tx);
      // O fc/fco gravado no rascunho é o snapshot que congela: os fatores
      // escolhidos do catálogo precisam continuar existindo.
      await this.assertFactorsFrozen(revision.items, tx);

      let totals: SheetTotals;
      try {
        const totalsRevision = await this.loadTotalsRevision(
          revisionId,
          restaurantId,
          new Set(),
          0,
          tx,
        );
        totals = computeTotals(totalsRevision);
      } catch (error) {
        // Erros de cálculo são entrada inválida, não falha do servidor.
        if (error instanceof CalculationError)
          throw new BadRequestException(error.message);
        throw error;
      }

      const yieldMode = revision.yieldMode ?? YieldMode.FORMULATION;
      if (
        yieldMode !== YieldMode.COMPONENT &&
        totals.contributingPcTotal !== undefined &&
        totals.contributingPcTotal !== null &&
        Number(totals.yieldWeight ?? revision.yieldWeight ?? 0) >
          totals.contributingPcTotal + 1e-6
      ) {
        const fmt = (value: number) =>
          value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
        throw new BadRequestException(
          `Rendimento informado (${fmt(Number(totals.yieldWeight ?? revision.yieldWeight ?? 0))} ${revision.yieldUnit}) excede o total de PC dos itens contribuintes (${fmt(totals.contributingPcTotal)} ${revision.yieldUnit})`,
        );
      }

      const now = new Date();
      const plannedPortions = totals.plannedPortions;
      const snapshotYield = totals.yieldWeight ?? revision.yieldWeight;

      // Aprovação é exclusiva por ficha: a aprovada anterior deixa de valer
      // no mesmo instante em que a nova passa a valer.
      await tx.technicalSheetRevision.updateMany({
        where: {
          sheetId,
          status: RevisionStatus.APPROVED,
          id: { not: revisionId },
          supersededAt: null,
        },
        data: { supersededAt: now },
      });

      await tx.technicalSheetRevision.update({
        where: { id: revisionId },
        data: {
          status: RevisionStatus.APPROVED,
          approvedBy: userId,
          approvedAt: now,
          validFrom: now,
          supersededAt: null,
          yieldWeight: snapshotYield,
          plannedPortions,
        },
      });

      await tx.auditLog.create({
        data: {
          restaurantId,
          userId,
          entity: 'TechnicalSheetRevision',
          entityId: revisionId,
          action: 'APPROVE',
          before: { status: 'IN_REVIEW' },
          after: { status: 'APPROVED' },
        },
      });

      const approved = await tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
        include: this.revisionDetailInclude,
      });
      return { ...approved, totals };
    });
  }

  private async attachTotals<T extends { id: string }>(
    revision: T,
    restaurantId: string,
  ) {
    try {
      const totals = await this.calculateRevisionTotals(
        revision.id,
        restaurantId,
      );
      return { ...revision, totals };
    } catch {
      return revision;
    }
  }

  private async loadTotalsRevision(
    revisionId: string,
    restaurantId: string,
    path: Set<string> = new Set(),
    depth = 0,
    db: TotalsDb = this.prisma,
  ): Promise<TotalsRevision> {
    if (path.has(revisionId)) {
      throw new CalculationError('Subreceita cria ciclo');
    }
    if (depth > 20) {
      throw new CalculationError('Subreceita excede a profundidade máxima');
    }

    const revision = await db.technicalSheetRevision.findFirst({
      where: { id: revisionId, sheet: { restaurantId } },
      include: {
        ...this.totalsRevisionInclude,
        sheet: { select: { name: true } },
      },
    });
    if (!revision)
      throw new NotFoundException(`Revision ${revisionId} not found`);

    const totals = await this.toTotalsRevision(
      revision,
      restaurantId,
      new Set([...path, revisionId]),
      depth,
      db,
    );
    return { ...totals, name: revision.sheet?.name ?? totals.name };
  }

  private async totalsFromContent(
    content: RevisionContentDto,
    restaurantId: string,
  ): Promise<TotalsRevision> {
    const items: TotalsItem[] = [];

    for (const item of content.items ?? []) {
      if (item.kind === SheetItemKind.INGREDIENT) {
        if (!item.ingredientId) {
          throw new BadRequestException('Item de insumo inválido');
        }

        const ingredient = await this.prisma.ingredient.findFirst({
          where: { id: item.ingredientId, restaurantId },
          include: { supplier: { select: { name: true } } },
        });
        if (!ingredient) throw new NotFoundException('Insumo não encontrado');

        const factors = await this.resolveItemFactors(this.prisma, item);

        items.push({
          kind: item.kind,
          base: item.base,
          quantity: item.quantity,
          unit: item.unit,
          fc: factors.fc,
          fco: factors.fco,
          yieldRole: this.resolveYieldRoleForPreview(item),
          ingredient: {
            id: ingredient.id,
            name: ingredient.name,
            unit: ingredient.unit,
            costPrice: this.numberOrNull(ingredient.costPrice),
            priceOrigin: ingredient.supplier?.name ?? null,
          },
        });
        continue;
      }

      if (!item.subrecipeRevisionId) {
        throw new BadRequestException('Item de subreceita inválido');
      }

      const subrecipe = await this.loadTotalsRevision(
        item.subrecipeRevisionId,
        restaurantId,
      );
      const factors = await this.resolveItemFactors(this.prisma, item);
      items.push({
        kind: item.kind,
        base: item.base,
        quantity: item.quantity,
        unit: item.unit,
        fc: factors.fc,
        fco: factors.fco,
        yieldRole: this.resolveYieldRoleForPreview(item),
        subrecipe,
      });
    }

    return {
      yieldWeight: content.yieldWeight ?? null,
      yieldUnit: content.yieldUnit ?? Unit.KG,
      yieldMode: content.yieldMode ?? YieldMode.FORMULATION,
      standardPortion: content.standardPortion ?? null,
      portionUnit: content.portionUnit ?? Unit.G,
      plannedPortions: content.plannedPortions ?? null,
      leftoverPolicy: content.leftoverPolicy ?? LeftoverPolicy.ALL_TO_PORTIONS,
      packagingCost: content.packagingCost ?? 0,
      otherCosts: content.otherCosts ?? 0,
      items,
    };
  }

  private async toTotalsRevision(
    source: TotalsSourceRevision,
    restaurantId: string,
    path: Set<string>,
    depth: number,
    db: TotalsDb = this.prisma,
  ): Promise<TotalsRevision> {
    const items: TotalsItem[] = [];

    for (const item of source.items) {
      const yieldRole =
        item.yieldRole ??
        (item.base === MeasurementBase.DIRECT
          ? YieldRole.AUXILIARY
          : YieldRole.CONTRIBUTING);

      if (item.kind === SheetItemKind.INGREDIENT) {
        if (!item.ingredient) {
          throw new CalculationError('Item de insumo sem insumo vinculado');
        }

        items.push({
          kind: item.kind,
          base: item.base,
          quantity: Number(item.quantity),
          unit: item.unit,
          fc: this.numberOrNull(item.fc),
          fco: this.numberOrNull(item.fco),
          yieldRole,
          ingredient: {
            id: item.ingredient.id,
            name: item.ingredient.name,
            unit: item.ingredient.unit,
            costPrice: this.numberOrNull(item.ingredient.costPrice),
            priceOrigin: item.ingredient.supplier?.name ?? null,
          },
        });
        continue;
      }

      if (!item.subrecipeRevisionId) {
        throw new CalculationError('Item de subreceita sem revisão vinculada');
      }

      const subrecipe = await this.loadTotalsRevision(
        item.subrecipeRevisionId,
        restaurantId,
        path,
        depth + 1,
        db,
      );
      items.push({
        kind: item.kind,
        base: item.base,
        quantity: Number(item.quantity),
        unit: item.unit,
        fc: this.numberOrNull(item.fc),
        fco: this.numberOrNull(item.fco),
        yieldRole,
        subrecipe,
      });
    }

    return {
      yieldWeight: this.numberOrNull(source.yieldWeight),
      yieldUnit: source.yieldUnit,
      yieldMode: source.yieldMode ?? YieldMode.FORMULATION,
      standardPortion: this.numberOrNull(source.standardPortion),
      portionUnit: source.portionUnit,
      plannedPortions: source.plannedPortions,
      leftoverPolicy: source.leftoverPolicy,
      packagingCost: this.numberOrNull(source.packagingCost) ?? 0,
      otherCosts: this.numberOrNull(source.otherCosts) ?? 0,
      items,
    };
  }

  private toCsvRevision(source: CsvSourceRevision): CsvRevision {
    return {
      sheet: source.sheet,
      revisionNumber: source.revisionNumber,
      status: source.status,
      approvedAt: source.approvedAt,
      createdAt: source.createdAt,
      yieldWeight: this.numberOrNull(source.yieldWeight),
      yieldUnit: source.yieldUnit,
      yieldMode: source.yieldMode ?? YieldMode.FORMULATION,
      standardPortion: this.numberOrNull(source.standardPortion),
      portionUnit: source.portionUnit,
      plannedPortions: source.plannedPortions,
      leftoverPolicy: source.leftoverPolicy,
      items: source.items.map((item) => ({
        sortOrder: item.sortOrder,
        kind: item.kind,
        name: item.ingredient?.name ?? item.subrecipeRevision?.sheet.name ?? '',
        base: item.base,
        quantity: Number(item.quantity),
        unit: item.unit,
        yieldRole:
          item.yieldRole ??
          (item.base === MeasurementBase.DIRECT
            ? YieldRole.AUXILIARY
            : YieldRole.CONTRIBUTING),
        fc: this.numberOrNull(item.fc),
        fco: this.numberOrNull(item.fco),
      })),
      steps: source.steps.map((step) => ({
        sortOrder: step.sortOrder,
        procedure: step.procedure,
        parameter: step.parameter,
        controlPoint: step.controlPoint,
        criterion: step.criterion,
      })),
      allergens: source.allergens.map((allergen) => ({
        name: allergen.name,
        crossContaminationRisk: allergen.crossContaminationRisk,
      })),
    };
  }

  private numberOrNull(value: DecimalValue | undefined): number | null {
    if (value === null || value === undefined) return null;
    return Number(value);
  }

  private assertApprovable(
    revision: Prisma.TechnicalSheetRevisionGetPayload<{
      include: { items: true };
    }>,
  ): void {
    if (revision.items.length === 0)
      throw new BadRequestException('Revisão precisa ter ao menos um item');
    if (
      revision.yieldMode !== YieldMode.COMPONENT &&
      !(Number(revision.yieldWeight) > 0)
    )
      throw new BadRequestException('Rendimento deve ser maior que zero');
    if (!(Number(revision.standardPortion) > 0))
      throw new BadRequestException('Porção padrão deve ser maior que zero');
    if (dimensionOf(revision.yieldUnit) !== dimensionOf(revision.portionUnit))
      throw new BadRequestException(
        'Unidade de rendimento e unidade de porção são incompatíveis',
      );

    for (const item of revision.items) {
      if (
        item.base === MeasurementBase.DIRECT &&
        item.yieldRole === YieldRole.CONTRIBUTING
      )
        throw new BadRequestException(
          'Quantidade direta não contribui para o rendimento',
        );
      if (item.base === MeasurementBase.PL && item.fc == null)
        throw new BadRequestException('Item PL exige fc para ser aprovado');
      if (
        item.base === MeasurementBase.PC &&
        (item.fc == null || item.fco == null)
      )
        throw new BadRequestException(
          'Item PC exige fc e fco para ser aprovado',
        );
    }

    if (revision.yieldMode === YieldMode.COMPONENT) {
      const contributors = revision.items.filter(
        (item) =>
          item.yieldRole === YieldRole.CONTRIBUTING ||
          (item.yieldRole == null && item.base !== MeasurementBase.DIRECT),
      );
      if (contributors.length === 0)
        throw new BadRequestException(
          'Modo componente exige ao menos um item contribuinte para o rendimento',
        );
    }
  }

  private async assertFactorsFrozen(
    items: Array<{ factorId: string | null; fcoFactorId: string | null }>,
    tx: Pick<Prisma.TransactionClient, 'yieldCatalogFactor'>,
  ): Promise<void> {
    const ids = [
      ...new Set(
        items.flatMap((item) =>
          [item.factorId, item.fcoFactorId].filter((id): id is string =>
            Boolean(id),
          ),
        ),
      ),
    ];
    // Item manual (ou sem fator) não referência nada a congelar: nada a consultar.
    if (ids.length === 0) return;

    const factors = await tx.yieldCatalogFactor.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const found = new Set(factors.map((factor) => factor.id));

    for (const id of ids) {
      if (!found.has(id))
        throw new BadRequestException('Fator do item não encontrado');
    }
  }

  private async replaceRevisionContent(
    tx: Prisma.TransactionClient,
    revisionId: string,
    content: RevisionContentDto,
    restaurantId: string,
  ) {
    const data: Prisma.TechnicalSheetRevisionUncheckedUpdateInput = {};
    const scalarKeys = [
      'yieldWeight',
      'yieldUnit',
      'yieldMode',
      'standardPortion',
      'portionUnit',
      'plannedPortions',
      'leftoverPolicy',
      'packagingCost',
      'otherCosts',
      'changeReason',
      'notes',
    ] as const;

    for (const key of scalarKeys) {
      if (content[key] !== undefined) {
        (data as Record<string, unknown>)[key] = content[key];
      }
    }

    if (Object.keys(data).length > 0) {
      await tx.technicalSheetRevision.update({
        where: { id: revisionId },
        data,
      });
    }

    if (content.items !== undefined) {
      await tx.sheetItem.deleteMany({ where: { revisionId } });

      const items: Prisma.SheetItemCreateManyInput[] = [];
      for (const [index, item] of content.items.entries()) {
        items.push(
          await this.buildSheetItem(tx, revisionId, index, item, restaurantId),
        );
      }
      await tx.sheetItem.createMany({ data: items });

      await this.assertNoCycles(revisionId, tx);
    }

    if (content.steps !== undefined) {
      await tx.sheetStep.deleteMany({ where: { revisionId } });
      await tx.sheetStep.createMany({
        data: content.steps.map((step, index) => ({
          revisionId,
          sortOrder: step.sortOrder ?? index,
          procedure: step.procedure,
          parameter: step.parameter ?? null,
          controlPoint: step.controlPoint ?? null,
          criterion: step.criterion ?? null,
          responsible: step.responsible ?? null,
          equipment: step.equipment ?? null,
          notes: step.notes ?? null,
        })),
      });
    }

    if (content.allergens !== undefined) {
      await tx.sheetAllergen.deleteMany({ where: { revisionId } });
      await tx.sheetAllergen.createMany({
        data: content.allergens.map((allergen) => ({
          revisionId,
          name: allergen.name,
          sourceItemId: allergen.sourceItemId ?? null,
          crossContaminationRisk: allergen.crossContaminationRisk ?? false,
          notes: allergen.notes ?? null,
        })),
      });
    }
  }

  private async resolveItemFactors(
    db: Pick<Prisma.TransactionClient, 'yieldCatalogFactor'>,
    item: SheetItemDto,
  ): Promise<{
    fc: number | null;
    fco: number | null;
    factorId: string | null;
    fcoFactorId: string | null;
    factorSource: 'FACTOR' | 'MANUAL' | 'MIXED' | null;
  }> {
    if (item.kind !== SheetItemKind.INGREDIENT || !item.ingredientId) {
      // Subreceita não consulta fator: fc/fco manuais são aceitos, ids não.
      if (item.factorId != null || item.fcoFactorId != null) {
        throw new BadRequestException('Item de subreceita não aceita fator');
      }
      const fc = item.fc ?? null;
      const fco = item.fco ?? null;
      return {
        fc,
        fco,
        factorId: null,
        fcoFactorId: null,
        factorSource: fc !== null || fco !== null ? 'MANUAL' : null,
      };
    }

    // Sequencial de propósito: os testes enfileiram os mocks na ordem FC, FCo.
    const fc = await this.resolveItemFactorField(db, {
      explicitId: item.factorId,
      manualValue: item.fc ?? null,
    });
    const fco = await this.resolveItemFactorField(db, {
      explicitId: item.fcoFactorId,
      manualValue: item.fco ?? null,
    });

    return {
      fc: fc.value,
      fco: fco.value,
      factorId: fc.factorId,
      fcoFactorId: fco.factorId,
      factorSource: this.factorSourceOf(fc.origin, fco.origin),
    };
  }

  private async resolveItemFactorField(
    db: Pick<Prisma.TransactionClient, 'yieldCatalogFactor'>,
    params: {
      explicitId?: string;
      manualValue: number | null;
    },
  ): Promise<{
    value: number | null;
    factorId: string | null;
    origin: 'FACTOR' | 'MANUAL' | null;
  }> {
    // Valor explícito no payload sempre vence e não consulta fator.
    if (params.manualValue !== null) {
      return { value: params.manualValue, factorId: null, origin: 'MANUAL' };
    }

    if (params.explicitId) {
      const factor = await db.yieldCatalogFactor.findUnique({
        where: { id: params.explicitId },
        select: { id: true, fator: true },
      });
      if (!factor) throw new NotFoundException('Fator não encontrado');
      return {
        value: Number(factor.fator),
        factorId: factor.id,
        origin: 'FACTOR',
      };
    }

    return { value: null, factorId: null, origin: null };
  }

  private factorSourceOf(
    fcOrigin: 'FACTOR' | 'MANUAL' | null,
    fcoOrigin: 'FACTOR' | 'MANUAL' | null,
  ): 'FACTOR' | 'MANUAL' | 'MIXED' | null {
    const hasFactor = fcOrigin === 'FACTOR' || fcoOrigin === 'FACTOR';
    const hasManual = fcOrigin === 'MANUAL' || fcoOrigin === 'MANUAL';

    if (!hasFactor && !hasManual) return null;
    if (hasFactor && hasManual) return 'MIXED';
    return hasFactor ? 'FACTOR' : 'MANUAL';
  }

  private async buildSheetItem(
    tx: Prisma.TransactionClient,
    revisionId: string,
    sortOrder: number,
    item: SheetItemDto,
    restaurantId: string,
  ): Promise<Prisma.SheetItemCreateManyInput> {
    if (!(item.quantity > 0))
      throw new BadRequestException(
        'Quantidade do item deve ser maior que zero',
      );

    if (item.kind === SheetItemKind.INGREDIENT) {
      if (!item.ingredientId || item.subrecipeRevisionId)
        throw new BadRequestException('Item de insumo inválido');

      const ingredient = await tx.ingredient.findFirst({
        where: { id: item.ingredientId, restaurantId },
      });
      if (!ingredient) throw new NotFoundException('Insumo não encontrado');
      if (dimensionOf(item.unit) !== dimensionOf(ingredient.unit))
        throw new BadRequestException('Unidade incompatível com o insumo');

      const factors = await this.resolveItemFactors(tx, item);
      const yieldRole = this.resolveYieldRoleForSave(item);

      return {
        revisionId,
        sortOrder,
        kind: item.kind,
        ingredientId: item.ingredientId,
        subrecipeRevisionId: null,
        base: item.base,
        quantity: item.quantity,
        unit: item.unit,
        yieldRole,
        ...factors,
        notes: item.notes ?? null,
      };
    }

    if (!item.subrecipeRevisionId || item.ingredientId)
      throw new BadRequestException('Item de subreceita inválido');
    if (item.subrecipeRevisionId === revisionId)
      throw new BadRequestException(
        'Subreceita não pode referenciar a própria revisão',
      );

    const subrecipe = await tx.technicalSheetRevision.findFirst({
      where: { id: item.subrecipeRevisionId, sheet: { restaurantId } },
    });
    if (!subrecipe) throw new NotFoundException('Subreceita não encontrada');
    if (subrecipe.status !== RevisionStatus.APPROVED)
      throw new BadRequestException('Subreceita precisa estar aprovada');
    if (dimensionOf(item.unit) !== dimensionOf(subrecipe.yieldUnit))
      throw new BadRequestException('Unidade incompatível com a subreceita');

    const factors = await this.resolveItemFactors(tx, item);
    const yieldRole = this.resolveYieldRoleForSave(item);

    return {
      revisionId,
      sortOrder,
      kind: item.kind,
      ingredientId: null,
      subrecipeRevisionId: item.subrecipeRevisionId,
      base: item.base,
      quantity: item.quantity,
      unit: item.unit,
      yieldRole,
      ...factors,
      notes: item.notes ?? null,
    };
  }

  private resolveYieldRoleForSave(item: SheetItemDto): YieldRole {
    if (item.base === MeasurementBase.DIRECT) {
      if (item.yieldRole === YieldRole.CONTRIBUTING) {
        throw new BadRequestException(
          'Quantidade direta não contribui para o rendimento',
        );
      }
      return item.yieldRole ?? YieldRole.AUXILIARY;
    }
    return item.yieldRole ?? YieldRole.CONTRIBUTING;
  }

  private resolveYieldRoleForPreview(item: SheetItemDto): YieldRole {
    if (item.base === MeasurementBase.DIRECT) {
      if (item.yieldRole === YieldRole.CONTRIBUTING) {
        throw new BadRequestException(
          'Quantidade direta não contribui para o rendimento',
        );
      }
      return item.yieldRole ?? YieldRole.AUXILIARY;
    }
    return item.yieldRole ?? YieldRole.CONTRIBUTING;
  }

  private async assertNoCycles(
    revisionId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const visited = new Set<string>();
    const queue: string[] = [revisionId];

    while (queue.length > 0) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);

      const items = await tx.sheetItem.findMany({
        where: { revisionId: current, kind: SheetItemKind.SUBRECIPE },
        select: { subrecipeRevisionId: true },
      });

      for (const item of items) {
        const next = item.subrecipeRevisionId;
        if (!next) continue;
        if (next === revisionId)
          throw new BadRequestException('Subreceita cria ciclo');
        if (!visited.has(next)) queue.push(next);
      }
    }
  }
}
