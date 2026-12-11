import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { PurchaseSource } from '@prisma/client';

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
        ...(query.name ? { name: { contains: query.name, mode: 'insensitive' } } : {}),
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
      dtoAny.costPrice !== undefined &&
      Number(dtoAny.costPrice) !== Number(existing.costPrice);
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

  async createPurchase(
    ingredientId: string,
    dto: CreatePurchaseDto,
    userId: string,
    restaurantId: string,
  ) {
    if (dto.quantity <= 0 || dto.totalValue <= 0) {
      throw new BadRequestException('Quantidade e valor total devem ser maiores que zero');
    }

    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id: ingredientId, restaurantId },
    });
    if (!ingredient) throw new NotFoundException(`Ingredient ${ingredientId} not found`);

    const supplier = await this.prisma.supplier.findFirst({
      where: { id: dto.supplierId, restaurantId },
    });
    if (!supplier) throw new NotFoundException('Fornecedor não encontrado');

    const unitPrice = dto.totalValue / dto.quantity;
    const purchasedAt = dto.purchasedAt ? new Date(dto.purchasedAt) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.create({
        data: {
          restaurantId,
          ingredientId,
          supplierId: dto.supplierId,
          quantity: dto.quantity,
          unit: ingredient.unit,
          unitPrice,
          totalValue: dto.totalValue,
          purchasedAt,
          source: PurchaseSource.MANUAL,
          notes: dto.notes ?? null,
          createdBy: userId,
        },
        include: { supplier: true },
      });

      await tx.ingredient.update({
        where: { id: ingredientId },
        data: { stock: { increment: dto.quantity } },
      });

      return purchase;
    });
  }

  async findPurchases(
    ingredientId: string,
    restaurantId: string,
    range?: { from?: Date; to?: Date },
  ) {
    const where: any = { ingredientId, restaurantId };
    if (range?.from || range?.to) {
      where.purchasedAt = {};
      if (range.from) where.purchasedAt.gte = range.from;
      if (range.to) where.purchasedAt.lte = range.to;
    }

    return this.prisma.purchase.findMany({
      where,
      include: { supplier: true },
      orderBy: { purchasedAt: 'desc' },
    });
  }

  async removePurchase(ingredientId: string, purchaseId: string, restaurantId: string) {
    const purchase = await this.prisma.purchase.findFirst({
      where: { id: purchaseId, ingredientId, restaurantId },
    });
    if (!purchase) throw new NotFoundException(`Purchase ${purchaseId} not found`);

    return this.prisma.$transaction(async (tx) => {
      const ingredient = await tx.ingredient.findFirst({
        where: { id: ingredientId, restaurantId },
      });
      if (!ingredient) throw new NotFoundException(`Ingredient ${ingredientId} not found`);

      if (Number(ingredient.stock) < Number(purchase.quantity)) {
        throw new ConflictException('Estoque insuficiente para estornar a compra');
      }

      await tx.purchase.delete({ where: { id: purchaseId } });
      return tx.ingredient.update({
        where: { id: ingredientId },
        data: { stock: { decrement: purchase.quantity } },
      });
    });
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
