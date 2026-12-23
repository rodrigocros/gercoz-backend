import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, YieldBasisKind } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma.service';
import { CreateYieldCatalogFactorDto } from './dto/create-yield-catalog-factor.dto';
import { UpdateYieldCatalogFactorDto } from './dto/update-yield-catalog-factor.dto';

type CatalogQuery = {
  categoryId?: string;
  foodId?: string;
  methodId?: string;
  factorTypeId?: string;
  search?: string;
  ids?: string | string[];
  page?: number | string;
  pageSize?: number | string;
};

const DEFAULT_CATALOG_PAGE_SIZE = 50;
const MAX_CATALOG_PAGE_SIZE = 200;

const parsePositiveInt = (
  value: number | string | undefined,
  fallback: number,
): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.floor(parsed);
};

const CATALOG_INCLUDE = {
  category: { select: { id: true, name: true } },
  food: { select: { id: true, name: true } },
  method: { select: { id: true, name: true } },
  presentation: { select: { id: true, name: true } },
  factorType: { select: { id: true, name: true } },
  denominator: { select: { id: true, name: true } },
  numerator: { select: { id: true, name: true } },
  source: { select: { id: true, name: true, url: true } },
  status: { select: { id: true, name: true } },
} satisfies Prisma.YieldCatalogFactorInclude;

type CatalogFactorRecord = Prisma.YieldCatalogFactorGetPayload<{
  include: typeof CATALOG_INCLUDE;
}>;

const DEFAULT_PRESENTATION = 'Cadastro manual';
const DEFAULT_STATUS = 'Cadastro manual';

@Injectable()
export class YieldsService {
  constructor(private prisma: PrismaService) {}

  async findCatalogFactors(query: CatalogQuery) {
    const search = query.search?.trim();
    const ids = Array.from(
      new Set(
        (Array.isArray(query.ids) ? query.ids : [query.ids ?? ''])
          .flatMap((value) => value.split(','))
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
    const page = parsePositiveInt(query.page, 1);
    const pageSize = Math.min(
      parsePositiveInt(query.pageSize, DEFAULT_CATALOG_PAGE_SIZE),
      MAX_CATALOG_PAGE_SIZE,
    );

    const where: Prisma.YieldCatalogFactorWhereInput = {
      archivedAt: null,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.foodId ? { foodId: query.foodId } : {}),
      ...(query.methodId ? { methodId: query.methodId } : {}),
      ...(query.factorTypeId ? { factorTypeId: query.factorTypeId } : {}),
      ...(ids.length > 0 ? { id: { in: ids } } : {}),
      ...(search
        ? {
            OR: [
              { id: { contains: search, mode: 'insensitive' } },
              { descricaoOriginal: { contains: search, mode: 'insensitive' } },
              { food: { name: { contains: search, mode: 'insensitive' } } },
              { method: { name: { contains: search, mode: 'insensitive' } } },
              { category: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.yieldCatalogFactor.count({ where }),
      this.prisma.yieldCatalogFactor.findMany({
        where,
        orderBy: [
          { category: { name: 'asc' } },
          { food: { name: 'asc' } },
          { method: { name: 'asc' } },
          { id: 'asc' },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: CATALOG_INCLUDE,
      }),
    ]);

    return {
      items: rows.map((row) => this.mapCatalogFactor(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getCatalogMetadata() {
    const [
      categories,
      foods,
      methods,
      factorTypes,
      presentations,
      statuses,
      sources,
      denominators,
      numerators,
    ] = await Promise.all([
      this.prisma.yieldCategory.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldFood.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          categories: { select: { categoryId: true } },
        },
      }),
      this.prisma.yieldMethod.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldFactorType.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldPresentation.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldCatalogStatus.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldSource.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, url: true },
      }),
      this.prisma.yieldBasis.findMany({
        where: { kind: YieldBasisKind.DENOMINATOR },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.yieldBasis.findMany({
        where: { kind: YieldBasisKind.NUMERATOR },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    return {
      categories,
      foods: foods.map((food) => ({
        id: food.id,
        name: food.name,
        categoryIds: food.categories.map((item) => item.categoryId),
      })),
      methods,
      factorTypes,
      presentations,
      statuses,
      sources,
      denominators,
      numerators,
    };
  }

  async createCatalogFactor(dto: CreateYieldCatalogFactorDto) {
    const category = await this.ensureCategory(dto.category);
    const food = await this.ensureFood(dto.food);
    const method = await this.ensureMethod(dto.method);
    const factorType = await this.ensureFactorType(dto.factorType);
    const presentation = await this.ensurePresentation(
      dto.presentation?.trim() || DEFAULT_PRESENTATION,
    );
    const status = await this.ensureStatus(
      dto.status?.trim() || DEFAULT_STATUS,
    );
    const denominator = await this.ensureBasis(
      YieldBasisKind.DENOMINATOR,
      dto.baseDenominador,
    );
    const numerator = await this.ensureBasis(
      YieldBasisKind.NUMERATOR,
      dto.baseNumerador,
    );
    const source = await this.ensureSource(dto.fonte, dto.url);
    await this.linkFoodCategory(food.id, category.id);

    const created = await this.prisma.yieldCatalogFactor.create({
      data: {
        id: this.newManualId(),
        categoryId: category.id,
        foodId: food.id,
        descricaoOriginal: dto.descricaoOriginal?.trim() || food.name,
        methodId: method.id,
        metodoOriginal: dto.metodoOriginal?.trim() || method.name,
        presentationId: presentation.id,
        factorTypeId: factorType.id,
        fator: dto.fator,
        rendimentoPercentual:
          dto.rendimentoPercentual ?? this.round(dto.fator * 100, 4),
        fatorComResiduos: dto.fatorComResiduos ?? null,
        sampleSize: dto.sampleSize ?? null,
        incerteza: this.optionalText(dto.incerteza) ?? null,
        minFactor: dto.minFactor ?? null,
        maxFactor: dto.maxFactor ?? null,
        tempCentroEstudoC: this.optionalText(dto.tempCentroEstudoC) ?? null,
        denominatorId: denominator.id,
        numeratorId: numerator.id,
        sourceId: source.id,
        localizador: this.optionalText(dto.localizador) ?? null,
        statusId: status.id,
        observacao: this.optionalText(dto.observacao) ?? null,
        isManual: true,
      },
      include: CATALOG_INCLUDE,
    });

    return this.mapCatalogFactor(created);
  }

  async updateCatalogFactor(id: string, dto: UpdateYieldCatalogFactorDto) {
    const existing = await this.findCatalogFactorOrFail(id);
    if (!existing.isManual) {
      throw new ConflictException(
        'Fator importado do catálogo não pode ser editado',
      );
    }

    const data: Prisma.YieldCatalogFactorUncheckedUpdateInput = {};

    if (dto.category !== undefined) {
      data.categoryId = (await this.ensureCategory(dto.category)).id;
    }
    if (dto.food !== undefined) {
      data.foodId = (await this.ensureFood(dto.food)).id;
    }
    if (dto.method !== undefined) {
      data.methodId = (await this.ensureMethod(dto.method)).id;
    }
    if (dto.factorType !== undefined) {
      data.factorTypeId = (await this.ensureFactorType(dto.factorType)).id;
    }
    if (dto.presentation !== undefined) {
      data.presentationId = (
        await this.ensurePresentation(
          dto.presentation.trim() || DEFAULT_PRESENTATION,
        )
      ).id;
    }
    if (dto.status !== undefined) {
      data.statusId = (
        await this.ensureStatus(dto.status.trim() || DEFAULT_STATUS)
      ).id;
    }
    if (dto.baseDenominador !== undefined) {
      data.denominatorId = (
        await this.ensureBasis(YieldBasisKind.DENOMINATOR, dto.baseDenominador)
      ).id;
    }
    if (dto.baseNumerador !== undefined) {
      data.numeratorId = (
        await this.ensureBasis(YieldBasisKind.NUMERATOR, dto.baseNumerador)
      ).id;
    }
    if (dto.fonte !== undefined || dto.url !== undefined) {
      data.sourceId = (
        await this.ensureSource(
          dto.fonte?.trim() || existing.source.name,
          dto.url,
        )
      ).id;
    }

    const foodId =
      typeof data.foodId === 'string' ? data.foodId : existing.foodId;
    const categoryId =
      typeof data.categoryId === 'string'
        ? data.categoryId
        : existing.categoryId;
    if (dto.food !== undefined || dto.category !== undefined) {
      await this.linkFoodCategory(foodId, categoryId);
    }

    if (dto.descricaoOriginal !== undefined) {
      data.descricaoOriginal =
        dto.descricaoOriginal.trim() ||
        (
          await this.prisma.yieldFood.findUnique({
            where: { id: foodId },
            select: { name: true },
          })
        )?.name ||
        existing.food.name;
    }
    if (dto.metodoOriginal !== undefined) {
      data.metodoOriginal =
        dto.metodoOriginal.trim() ||
        (
          await this.prisma.yieldMethod.findUnique({
            where: { id: this.relationId(data.methodId, existing.methodId) },
            select: { name: true },
          })
        )?.name ||
        existing.method.name;
    }
    if (dto.fator !== undefined) {
      data.fator = dto.fator;
      if (dto.rendimentoPercentual === undefined) {
        data.rendimentoPercentual = this.round(dto.fator * 100, 4);
      }
    }
    if (dto.rendimentoPercentual !== undefined) {
      data.rendimentoPercentual = dto.rendimentoPercentual;
    }
    if (dto.fatorComResiduos !== undefined) {
      data.fatorComResiduos = dto.fatorComResiduos;
    }
    if (dto.sampleSize !== undefined) data.sampleSize = dto.sampleSize;
    if (dto.incerteza !== undefined) {
      data.incerteza = this.optionalText(dto.incerteza);
    }
    if (dto.minFactor !== undefined) data.minFactor = dto.minFactor;
    if (dto.maxFactor !== undefined) data.maxFactor = dto.maxFactor;
    if (dto.tempCentroEstudoC !== undefined) {
      data.tempCentroEstudoC = this.optionalText(dto.tempCentroEstudoC);
    }
    if (dto.localizador !== undefined) {
      data.localizador = this.optionalText(dto.localizador);
    }
    if (dto.observacao !== undefined) {
      data.observacao = this.optionalText(dto.observacao);
    }

    const updated = await this.prisma.yieldCatalogFactor.update({
      where: { id },
      data,
      include: CATALOG_INCLUDE,
    });
    return this.mapCatalogFactor(updated);
  }

  async deleteCatalogFactor(id: string) {
    const existing = await this.findCatalogFactorOrFail(id);
    if (!existing.isManual) {
      throw new ConflictException(
        'Fator importado do catálogo não pode ser excluído',
      );
    }

    const usage = await this.prisma.sheetItem.count({
      where: { OR: [{ factorId: id }, { fcoFactorId: id }] },
    });
    if (usage > 0) {
      throw new ConflictException('Fator está em uso em fichas técnicas');
    }

    await this.prisma.yieldCatalogFactor.delete({ where: { id } });
  }

  private async findCatalogFactorOrFail(id: string) {
    const factor = await this.prisma.yieldCatalogFactor.findUnique({
      where: { id },
      include: CATALOG_INCLUDE,
    });
    if (!factor) throw new NotFoundException('Fator não encontrado');
    return factor;
  }

  private relationId(next: unknown, fallback: string): string {
    return typeof next === 'string' ? next : fallback;
  }

  private mapCatalogFactor(row: CatalogFactorRecord) {
    return {
      ...row,
      fator: Number(row.fator),
      rendimentoPercentual: Number(row.rendimentoPercentual),
      fatorComResiduos:
        row.fatorComResiduos === null ? null : Number(row.fatorComResiduos),
      minFactor: row.minFactor === null ? null : Number(row.minFactor),
      maxFactor: row.maxFactor === null ? null : Number(row.maxFactor),
    };
  }

  private ensureCategory(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldCategory.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensureFood(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldFood.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensureMethod(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldMethod.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensureFactorType(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldFactorType.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensurePresentation(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldPresentation.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensureStatus(name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldCatalogStatus.upsert({
      where: { name: trimmed },
      create: { name: trimmed },
      update: {},
    });
  }

  private ensureSource(name: string, url?: string) {
    const trimmed = name.trim();
    const normalizedUrl =
      url !== undefined ? this.optionalText(url) : undefined;
    return this.prisma.yieldSource.upsert({
      where: { name: trimmed },
      create: { name: trimmed, url: normalizedUrl ?? null },
      update: normalizedUrl !== undefined ? { url: normalizedUrl } : {},
    });
  }

  private ensureBasis(kind: YieldBasisKind, name: string) {
    const trimmed = name.trim();
    return this.prisma.yieldBasis.upsert({
      where: { kind_name: { kind, name: trimmed } },
      create: { kind, name: trimmed },
      update: {},
    });
  }

  private linkFoodCategory(foodId: string, categoryId: string) {
    return this.prisma.yieldFoodCategory.upsert({
      where: { foodId_categoryId: { foodId, categoryId } },
      create: { foodId, categoryId },
      update: {},
    });
  }

  private newManualId(): string {
    return `MAN-${randomUUID().split('-')[0].toUpperCase()}`;
  }

  private optionalText(value?: string): string | null | undefined {
    if (value === undefined) return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private round(value: number, digits: number): number {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }
}
