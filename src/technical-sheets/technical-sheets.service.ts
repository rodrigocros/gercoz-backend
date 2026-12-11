import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MeasurementBase,
  Prisma,
  RevisionStatus,
  SheetItemKind,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import {
  CalculationError,
  convertQuantity,
  dimensionOf,
} from './calculation/units';
import { CreateRevisionDto } from './dto/create-revision.dto';
import { CreateTechnicalSheetDto } from './dto/create-technical-sheet.dto';
import { RevisionContentDto, SheetItemDto } from './dto/revision-content.dto';
import { UpdateRevisionDto } from './dto/update-revision.dto';
import { UpdateTechnicalSheetDto } from './dto/update-technical-sheet.dto';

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
      },
    },
    steps: { orderBy: { sortOrder: 'asc' as const } },
    allergens: true,
  };

  async findAll(
    query: { isActive?: boolean; name?: string },
    restaurantId: string,
  ) {
    const sheets = await this.prisma.technicalSheet.findMany({
      where: {
        restaurantId,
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
        revisions: { orderBy: { revisionNumber: 'desc' } },
        product: true,
      },
    });
    if (!sheet) throw new NotFoundException(`Technical sheet ${id} not found`);
    return sheet;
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
    return this.prisma.$transaction(async (tx) => {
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
              fc: item.fc,
              fco: item.fco,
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

  async updateRevision(
    sheetId: string,
    revisionId: string,
    dto: UpdateRevisionDto,
    restaurantId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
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
  }

  async submitRevision(
    sheetId: string,
    revisionId: string,
    restaurantId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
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
  }

  async approveRevision(
    sheetId: string,
    revisionId: string,
    userId: string,
    restaurantId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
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

      const now = new Date();
      let plannedPortions = revision.plannedPortions;
      if (plannedPortions == null) {
        try {
          plannedPortions = Math.floor(
            convertQuantity(
              Number(revision.yieldWeight),
              revision.yieldUnit,
              revision.portionUnit,
            ) / Number(revision.standardPortion),
          );
        } catch (error) {
          // Erros de cálculo são entrada inválida, não falha do servidor.
          if (error instanceof CalculationError)
            throw new BadRequestException(error.message);
          throw error;
        }
      }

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

      return tx.technicalSheetRevision.findFirst({
        where: { id: revisionId, sheetId, sheet: { restaurantId } },
        include: this.revisionDetailInclude,
      });
    });
  }

  private assertApprovable(
    revision: Prisma.TechnicalSheetRevisionGetPayload<{
      include: { items: true };
    }>,
  ): void {
    if (revision.items.length === 0)
      throw new BadRequestException('Revisão precisa ter ao menos um item');
    if (!(Number(revision.yieldWeight) > 0))
      throw new BadRequestException('Rendimento deve ser maior que zero');
    if (!(Number(revision.standardPortion) > 0))
      throw new BadRequestException('Porção padrão deve ser maior que zero');

    for (const item of revision.items) {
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

      return {
        revisionId,
        sortOrder,
        kind: item.kind,
        ingredientId: item.ingredientId,
        subrecipeRevisionId: null,
        base: item.base,
        quantity: item.quantity,
        unit: item.unit,
        fc: item.fc ?? null,
        fco: item.fco ?? null,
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

    return {
      revisionId,
      sortOrder,
      kind: item.kind,
      ingredientId: null,
      subrecipeRevisionId: item.subrecipeRevisionId,
      base: item.base,
      quantity: item.quantity,
      unit: item.unit,
      fc: item.fc ?? null,
      fco: item.fco ?? null,
      notes: item.notes ?? null,
    };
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
