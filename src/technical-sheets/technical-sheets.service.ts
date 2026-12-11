import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RevisionStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CreateTechnicalSheetDto } from './dto/create-technical-sheet.dto';
import { UpdateTechnicalSheetDto } from './dto/update-technical-sheet.dto';
import { RevisionContentDto } from './dto/revision-content.dto';

@Injectable()
export class TechnicalSheetsService {
  constructor(private readonly prisma: PrismaService) {}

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

  // Task 5 estende com itens/etapas/alergênicos e validação de subreceita;
  // por ora grava apenas os campos escalares presentes no conteúdo.
  private async replaceRevisionContent(
    tx: Prisma.TransactionClient,
    revisionId: string,
    content: RevisionContentDto,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- usado na Task 5 para validar itens/subreceitas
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

    if (Object.keys(data).length === 0) return;

    await tx.technicalSheetRevision.update({ where: { id: revisionId }, data });
  }
}
