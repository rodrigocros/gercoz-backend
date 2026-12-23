import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { StockAdjustmentDto, StockLossDto } from './dto/stock-manual.dto';
import { Prisma, PurchaseSource, StockMovementType } from '@prisma/client';
import { StockService } from '../stock/stock.service';

@Injectable()
export class IngredientsService {
  constructor(
    private prisma: PrismaService,
    private eventEmitter: EventEmitter2,
    private stock: StockService,
  ) {}

  async findAll(
    query: { isActive?: boolean; name?: string },
    restaurantId: string,
  ) {
    const ingredients = await this.prisma.ingredient.findMany({
      where: {
        restaurantId,
        archivedAt: null,
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.name
          ? { name: { contains: query.name, mode: 'insensitive' } }
          : {}),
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

  async create(
    dto: CreateIngredientDto,
    _userId: string,
    restaurantId: string,
  ) {
    return this.prisma.ingredient.create({
      data: {
        name: dto.name,
        description: dto.description,
        unit: dto.unit,
        costPrice: 0,
        supplierId: null,
        stock: 0,
        minStock: dto.minStock ?? 0,
        isActive: dto.isActive ?? true,
        restaurantId,
      },
    });
  }

  async update(
    id: string,
    dto: UpdateIngredientDto,
    _userId: string,
    restaurantId: string,
  ) {
    const existing = await this.prisma.ingredient.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);

    if (dto.unit && dto.unit !== existing.unit) {
      const purchases = await this.prisma.purchase.count({
        where: { ingredientId: id, restaurantId },
      });
      if (purchases > 0) {
        throw new ConflictException(
          'Não é possível alterar a unidade de um ingrediente com compras',
        );
      }
    }

    return this.prisma.ingredient.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.minStock !== undefined ? { minStock: dto.minStock } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async createPurchase(
    ingredientId: string,
    dto: CreatePurchaseDto,
    userId: string,
    restaurantId: string,
  ) {
    if (dto.quantity <= 0 || dto.totalValue <= 0) {
      throw new BadRequestException(
        'Quantidade e valor total devem ser maiores que zero',
      );
    }

    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id: ingredientId, restaurantId },
    });
    if (!ingredient)
      throw new NotFoundException(`Ingredient ${ingredientId} not found`);

    const supplier = await this.prisma.supplier.findFirst({
      where: { id: dto.supplierId, restaurantId },
    });
    if (!supplier) throw new NotFoundException('Fornecedor não encontrado');

    const unitPrice = dto.totalValue / dto.quantity;
    const purchasedAt = dto.purchasedAt
      ? new Date(dto.purchasedAt)
      : new Date();
    if (Number.isNaN(purchasedAt.getTime())) {
      throw new BadRequestException('Data da compra inválida');
    }
    const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) {
      throw new BadRequestException('Data de validade inválida');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.purchase.findFirst({
        where: { ingredientId, restaurantId },
        orderBy: { purchasedAt: 'desc' },
      });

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
          lot: dto.lot ?? null,
          expiryDate,
          source: PurchaseSource.MANUAL,
          invoiceNumber: dto.invoiceNumber ?? null,
          notes: dto.notes ?? null,
          createdBy: userId,
        },
        include: { supplier: true },
      });

      const isMostRecent =
        !latest ||
        purchasedAt.getTime() >= new Date(latest.purchasedAt).getTime();
      const priceChanged =
        isMostRecent && Number(ingredient.costPrice) !== unitPrice;
      const supplierChanged =
        isMostRecent && (ingredient.supplierId ?? null) !== dto.supplierId;

      await this.stock.credit(tx, {
        restaurantId,
        ingredientId,
        quantity: dto.quantity,
        type: StockMovementType.PURCHASE,
        unitCost: unitPrice,
        totalCost: dto.totalValue,
        purchaseId: purchase.id,
        createdBy: userId,
        notes: dto.notes ?? null,
      });

      if (isMostRecent) {
        await tx.ingredient.update({
          where: { id: ingredientId },
          data: { costPrice: unitPrice, supplierId: dto.supplierId },
        });
      }

      if (priceChanged || supplierChanged) {
        await tx.ingredientPriceHistory.create({
          data: {
            ingredientId,
            price: unitPrice,
            changedBy: userId,
            supplierId: dto.supplierId,
          },
        });
      }

      return { purchase, priceChanged };
    });

    if (result.priceChanged) {
      this.eventEmitter.emit('ingredient.price_updated', {
        ingredientId,
        newCostPrice: unitPrice,
      });
    }

    return result.purchase;
  }

  async adjustStock(
    ingredientId: string,
    dto: StockAdjustmentDto,
    userId: string,
    restaurantId: string,
  ) {
    const reason = dto.reason?.trim();
    if (!reason) throw new BadRequestException('Informe o motivo do ajuste');

    return this.prisma.$transaction(async (tx) =>
      this.stock.adjust(tx, {
        restaurantId,
        ingredientId,
        quantity: dto.quantity,
        type: StockMovementType.ADJUSTMENT,
        createdBy: userId,
        notes: reason,
      }),
    );
  }

  async registerLoss(
    ingredientId: string,
    dto: StockLossDto,
    userId: string,
    restaurantId: string,
  ) {
    const reason = dto.reason?.trim();
    if (!reason) throw new BadRequestException('Informe o motivo da perda');

    return this.prisma.$transaction(async (tx) =>
      this.stock.debit(tx, {
        restaurantId,
        ingredientId,
        quantity: dto.quantity,
        type: StockMovementType.LOSS,
        createdBy: userId,
        notes: reason,
      }),
    );
  }

  async findPurchases(
    ingredientId: string,
    restaurantId: string,
    range?: { from?: Date; to?: Date },
  ) {
    const purchasedAt: Prisma.DateTimeFilter = {};
    if (range?.from) purchasedAt.gte = range.from;
    if (range?.to) purchasedAt.lte = range.to;
    const where: Prisma.PurchaseWhereInput = {
      ingredientId,
      restaurantId,
      ...(range?.from || range?.to ? { purchasedAt } : {}),
    };

    return this.prisma.purchase.findMany({
      where,
      include: { supplier: true },
      orderBy: { purchasedAt: 'desc' },
    });
  }

  async removePurchase(
    ingredientId: string,
    purchaseId: string,
    restaurantId: string,
    userId?: string,
  ) {
    const purchase = await this.prisma.purchase.findFirst({
      where: { id: purchaseId, ingredientId, restaurantId },
    });
    if (!purchase)
      throw new NotFoundException(`Purchase ${purchaseId} not found`);
    if (purchase.invoiceId) {
      throw new ConflictException(
        'Compra vinculada a uma nota de compra não pode ser excluída individualmente. Exclua a nota.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const ingredient = await tx.ingredient.findFirst({
        where: { id: ingredientId, restaurantId },
      });
      if (!ingredient)
        throw new NotFoundException(`Ingredient ${ingredientId} not found`);

      await this.stock.debit(tx, {
        restaurantId,
        ingredientId,
        quantity: Number(purchase.quantity),
        type: StockMovementType.PURCHASE_REVERSAL,
        unitCost: Number(purchase.unitPrice),
        totalCost: Number(purchase.totalValue),
        purchaseId: purchase.id,
        createdBy: userId ?? purchase.createdBy,
        notes: 'Exclusão de compra',
      });

      await tx.purchase.delete({ where: { id: purchaseId } });

      const latest = await tx.purchase.findFirst({
        where: { ingredientId, restaurantId },
        orderBy: { purchasedAt: 'desc' },
      });

      const newCostPrice = latest ? Number(latest.unitPrice) : 0;
      const newSupplierId = latest ? latest.supplierId : null;
      const priceChanged = Number(ingredient.costPrice) !== newCostPrice;
      const supplierChanged = (ingredient.supplierId ?? null) !== newSupplierId;

      if (priceChanged || supplierChanged) {
        await tx.ingredientPriceHistory.create({
          data: {
            ingredientId,
            price: newCostPrice,
            changedBy: userId ?? purchase.createdBy,
            supplierId: newSupplierId,
          },
        });
      }

      const updated = await tx.ingredient.update({
        where: { id: ingredientId },
        data: {
          ...(priceChanged || supplierChanged
            ? { costPrice: newCostPrice, supplierId: newSupplierId }
            : {}),
        },
      });

      return { updated, priceChanged, newCostPrice };
    });

    if (result.priceChanged) {
      this.eventEmitter.emit('ingredient.price_updated', {
        ingredientId,
        newCostPrice: result.newCostPrice,
      });
    }

    return result.updated;
  }

  async getPriceHistory(id: string, restaurantId: string) {
    const existing = await this.prisma.ingredient.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);

    return this.prisma.ingredientPriceHistory.findMany({
      where: { ingredientId: id },
      include: { supplier: true, user: true },
      orderBy: { changedAt: 'desc' },
    });
  }

  async remove(id: string, restaurantId: string) {
    const existing = await this.prisma.ingredient.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Ingredient ${id} not found`);
    return this.prisma.ingredient.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
