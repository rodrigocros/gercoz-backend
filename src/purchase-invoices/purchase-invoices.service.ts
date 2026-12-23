import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PurchaseSource, StockMovementType } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { StockService } from '../stock/stock.service';
import { CreatePurchaseInvoiceDto } from './dto/create-purchase-invoice.dto';
import { allocateInvoice } from './purchase-invoices.calculation';

const INVOICE_INCLUDE = {
  supplier: true,
  user: { select: { id: true, name: true } },
  purchases: {
    include: {
      ingredient: { select: { id: true, name: true, unit: true } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

@Injectable()
export class PurchaseInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(
    dto: CreatePurchaseInvoiceDto,
    userId: string,
    restaurantId: string,
  ) {
    if (!dto.items?.length) {
      throw new BadRequestException('Informe ao menos um item na nota');
    }
    const ingredientIds = dto.items.map((item) => item.ingredientId);
    if (new Set(ingredientIds).size !== ingredientIds.length) {
      throw new BadRequestException(
        'Um insumo não pode aparecer mais de uma vez na mesma nota',
      );
    }

    const supplier = await this.prisma.supplier.findFirst({
      where: { id: dto.supplierId, restaurantId },
    });
    if (!supplier) throw new NotFoundException('Fornecedor não encontrado');

    const ingredients = await this.prisma.ingredient.findMany({
      where: { id: { in: ingredientIds }, restaurantId },
    });
    const ingredientById = new Map(
      ingredients.map((ingredient) => [ingredient.id, ingredient]),
    );
    for (const ingredientId of ingredientIds) {
      if (!ingredientById.has(ingredientId)) {
        throw new NotFoundException(`Insumo ${ingredientId} não encontrado`);
      }
    }

    const purchasedAt = dto.purchasedAt
      ? new Date(dto.purchasedAt)
      : new Date();
    if (Number.isNaN(purchasedAt.getTime())) {
      throw new BadRequestException('Data da compra inválida');
    }

    const allocation = allocateInvoice(dto.items, {
      freight: dto.freight,
      discount: dto.discount,
      taxes: dto.taxes,
    });

    for (const rawItem of dto.items) {
      if (rawItem.expiryDate) {
        const expiry = new Date(rawItem.expiryDate);
        if (Number.isNaN(expiry.getTime())) {
          throw new BadRequestException('Data de validade inválida');
        }
      }
    }

    const invoiceNumber = dto.invoiceNumber?.trim() || null;
    if (invoiceNumber) {
      const duplicate = await this.prisma.purchaseInvoice.findFirst({
        where: {
          restaurantId,
          supplierId: dto.supplierId,
          invoiceNumber,
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(
          'Já existe uma nota com este número para este fornecedor',
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.create({
        data: {
          restaurantId,
          supplierId: dto.supplierId,
          invoiceNumber,
          accessKey: dto.accessKey?.trim() || null,
          purchasedAt,
          freight: dto.freight ?? 0,
          discount: dto.discount ?? 0,
          taxes: dto.taxes ?? 0,
          notes: dto.notes ?? null,
          totalValue: allocation.totalValue,
          createdBy: userId,
        },
      });

      const priceEvents: Array<{
        ingredientId: string;
        newCostPrice: number;
      }> = [];

      for (let index = 0; index < allocation.items.length; index += 1) {
        const item = allocation.items[index];
        const rawItem = dto.items[index];
        const ingredient = ingredientById.get(item.ingredientId);
        const expiryDate = rawItem.expiryDate
          ? new Date(rawItem.expiryDate)
          : null;

        const purchase = await tx.purchase.create({
          data: {
            restaurantId,
            ingredientId: ingredient.id,
            supplierId: dto.supplierId,
            invoiceId: invoice.id,
            quantity: item.quantity,
            unit: ingredient.unit,
            unitPrice: item.landedUnitPrice,
            totalValue: item.landedTotal,
            purchasedAt,
            lot: rawItem.lot?.trim() || null,
            expiryDate,
            source: PurchaseSource.INVOICE,
            invoiceNumber,
            notes: rawItem.notes ?? null,
            createdBy: userId,
          },
        });

        await this.stock.credit(tx, {
          restaurantId,
          ingredientId: ingredient.id,
          quantity: item.quantity,
          type: StockMovementType.PURCHASE,
          unitCost: item.landedUnitPrice,
          totalCost: item.landedTotal,
          purchaseId: purchase.id,
          purchaseInvoiceId: invoice.id,
          createdBy: userId,
          notes: invoiceNumber ? `Nota ${invoiceNumber}` : 'Nota de compra',
        });

        const latest = await tx.purchase.findFirst({
          where: { ingredientId: ingredient.id, restaurantId },
          orderBy: [{ purchasedAt: 'desc' }, { createdAt: 'desc' }],
        });
        const isMostRecent = !latest || latest.id === purchase.id;
        const currentCost = Number(ingredient.costPrice);
        const costChanged =
          isMostRecent && currentCost !== item.landedUnitPrice;
        const supplierChanged =
          isMostRecent && (ingredient.supplierId ?? null) !== dto.supplierId;

        if (isMostRecent) {
          await tx.ingredient.update({
            where: { id: ingredient.id },
            data: {
              costPrice: item.landedUnitPrice,
              supplierId: dto.supplierId,
            },
          });
          if (costChanged || supplierChanged) {
            await tx.ingredientPriceHistory.create({
              data: {
                ingredientId: ingredient.id,
                price: item.landedUnitPrice,
                changedBy: userId,
                supplierId: dto.supplierId,
              },
            });
          }
          if (costChanged) {
            priceEvents.push({
              ingredientId: ingredient.id,
              newCostPrice: item.landedUnitPrice,
            });
          }
        }
      }

      const created = await tx.purchaseInvoice.findUnique({
        where: { id: invoice.id },
        include: INVOICE_INCLUDE,
      });
      return { created, priceEvents };
    });

    for (const event of result.priceEvents) {
      this.eventEmitter.emit('ingredient.price_updated', event);
    }

    return result.created;
  }

  async findAll(restaurantId: string) {
    return this.prisma.purchaseInvoice.findMany({
      where: { restaurantId },
      orderBy: { purchasedAt: 'desc' },
      include: INVOICE_INCLUDE,
    });
  }

  async findOne(id: string, restaurantId: string) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: { id, restaurantId },
      include: INVOICE_INCLUDE,
    });
    if (!invoice) throw new NotFoundException('Nota de compra não encontrada');
    return invoice;
  }

  async remove(id: string, userId: string, restaurantId: string) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: { id, restaurantId },
      include: {
        purchases: {
          include: { ingredient: true },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Nota de compra não encontrada');

    const result = await this.prisma.$transaction(async (tx) => {
      for (const purchase of invoice.purchases) {
        await this.stock.debit(tx, {
          restaurantId,
          ingredientId: purchase.ingredientId,
          quantity: Number(purchase.quantity),
          type: StockMovementType.PURCHASE_REVERSAL,
          unitCost: Number(purchase.unitPrice),
          totalCost: Number(purchase.totalValue),
          purchaseId: purchase.id,
          purchaseInvoiceId: invoice.id,
          createdBy: userId,
          notes: 'Estorno da exclusão da nota de compra',
        });
      }

      await tx.purchaseInvoice.delete({ where: { id } });

      const priceEvents: Array<{
        ingredientId: string;
        newCostPrice: number;
      }> = [];
      const seen = new Set<string>();
      for (const purchase of invoice.purchases) {
        if (seen.has(purchase.ingredientId)) continue;
        seen.add(purchase.ingredientId);

        const latest = await tx.purchase.findFirst({
          where: { ingredientId: purchase.ingredientId, restaurantId },
          orderBy: [{ purchasedAt: 'desc' }, { createdAt: 'desc' }],
        });
        const newCostPrice = latest ? Number(latest.unitPrice) : 0;
        const newSupplierId = latest ? latest.supplierId : null;
        const ingredient = purchase.ingredient;
        const changed =
          Number(ingredient.costPrice) !== newCostPrice ||
          (ingredient.supplierId ?? null) !== newSupplierId;

        if (changed) {
          await tx.ingredient.update({
            where: { id: ingredient.id },
            data: { costPrice: newCostPrice, supplierId: newSupplierId },
          });
          await tx.ingredientPriceHistory.create({
            data: {
              ingredientId: ingredient.id,
              price: newCostPrice,
              changedBy: userId,
              supplierId: newSupplierId,
            },
          });
          if (Number(ingredient.costPrice) !== newCostPrice) {
            priceEvents.push({
              ingredientId: ingredient.id,
              newCostPrice,
            });
          }
        }
      }

      return priceEvents;
    });

    for (const event of result) {
      this.eventEmitter.emit('ingredient.price_updated', event);
    }

    return { id, deleted: true };
  }
}
