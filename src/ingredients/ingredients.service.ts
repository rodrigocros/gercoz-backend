import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';

@Injectable()
export class IngredientsService {
  constructor(
    private prisma: PrismaService,
    private eventEmitter: EventEmitter2,
  ) {}

  async findAll(query: { isActive?: boolean; name?: string }, restaurantId: string) {
    const ingredients = await this.prisma.ingredient.findMany({
      where: {
        restaurantId,
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.name ? { name: { contains: query.name } } : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        supplier: true,
        _count: { select: { purchases: true } },
      },
    });

    return ingredients.map(({ _count, ...rest }) => ({
      ...rest,
      purchaseCount: _count.purchases,
    }));
  }

  async findOne(id: string, restaurantId: string) {
    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id, restaurantId },
      include: {
        supplier: true,
        _count: { select: { purchases: true } },
        priceHistory: {
          orderBy: { changedAt: 'desc' },
          take: 10,
          include: { supplier: true },
        },
      },
    });
    if (!ingredient) throw new NotFoundException(`Ingredient ${id} not found`);

    const { _count, ...rest } = ingredient;
    return { ...rest, purchaseCount: _count.purchases };
  }

  async create(dto: CreateIngredientDto, _userId: string, restaurantId: string) {
    const supplierId = dto.supplierId?.trim() || null;

    if (supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: supplierId, restaurantId },
      });
      if (!supplier) throw new NotFoundException('Fornecedor não encontrado');
    }

    return this.prisma.ingredient.create({
      data: { ...dto, supplierId, restaurantId },
    });
  }

  async update(id: string, dto: UpdateIngredientDto, userId: string, restaurantId: string) {
    const existing = await this.prisma.ingredient.findFirst({ where: { id, restaurantId } });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);

    const supplierId =
      'supplierId' in dto ? (dto.supplierId?.trim() || null) : existing.supplierId;

    if ('supplierId' in dto && supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: supplierId, restaurantId },
      });
      if (!supplier) throw new NotFoundException('Fornecedor não encontrado');
    }

    if (dto.unit && dto.unit !== existing.unit) {
      const purchases = await this.prisma.purchase.count({
        where: { ingredientId: id, restaurantId },
      });
      if (purchases > 0) {
        throw new ConflictException('Não é possível alterar a unidade de um ingrediente com compras');
      }
    }

    const dtoAny = dto as any;
    const priceChanged =
      dtoAny.costPrice !== undefined && dtoAny.costPrice !== existing.costPrice;
    const supplierChanged =
      'supplierId' in dto && supplierId !== existing.supplierId;

    const updated = await this.prisma.ingredient.update({
      where: { id },
      data: { ...dtoAny, supplierId },
    });

    if (priceChanged || supplierChanged) {
      await this.prisma.ingredientPriceHistory.create({
        data: {
          ingredientId: id,
          price: dtoAny.costPrice ?? existing.costPrice,
          changedBy: userId,
          supplierId: supplierId ?? null,
        },
      });

      if (priceChanged) {
        this.eventEmitter.emit('ingredient.price_updated', {
          ingredientId: id,
          newCostPrice: dtoAny.costPrice,
        });
      }
    }

    return updated;
  }

  async getPriceHistory(id: string, restaurantId: string) {
    const existing = await this.prisma.ingredient.findFirst({ where: { id, restaurantId } });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);

    return this.prisma.ingredientPriceHistory.findMany({
      where: { ingredientId: id },
      include: { supplier: true, user: true },
      orderBy: { changedAt: 'desc' },
    });
  }

  async remove(id: string, restaurantId: string) {
    const existing = await this.prisma.ingredient.findFirst({ where: { id, restaurantId } });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);
    return this.prisma.ingredient.update({ where: { id }, data: { isActive: false } });
  }
}
