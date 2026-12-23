import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';

const normalizePrefix = (prefix: string | undefined): string => {
  const trimmed = prefix?.trim() ?? '';
  if (!trimmed) {
    throw new BadRequestException('Informe o prefixo dos registros de teste');
  }
  if (!trimmed.toUpperCase().startsWith('TESTE')) {
    throw new BadRequestException(
      'O prefixo precisa começar com TESTE para evitar arquivamento acidental',
    );
  }
  return trimmed;
};

@Injectable()
export class TestCleanupService {
  constructor(private readonly prisma: PrismaService) {}

  private nameFilter(prefix: string) {
    return { startsWith: prefix, mode: 'insensitive' as const };
  }

  async preview(prefixInput: string, restaurantId: string) {
    const prefix = normalizePrefix(prefixInput);
    const name = this.nameFilter(prefix);
    const [suppliers, ingredients, factors, sheets, orders, products] =
      await Promise.all([
        this.prisma.supplier.findMany({
          where: { restaurantId, archivedAt: null, name },
          select: { id: true, name: true },
        }),
        this.prisma.ingredient.findMany({
          where: { restaurantId, archivedAt: null, name },
          select: { id: true, name: true },
        }),
        this.prisma.yieldCatalogFactor.findMany({
          where: {
            archivedAt: null,
            OR: [
              { id: { startsWith: prefix, mode: 'insensitive' } },
              { descricaoOriginal: name },
              { metodoOriginal: name },
              { observacao: name },
            ],
          },
          select: { id: true, descricaoOriginal: true },
        }),
        this.prisma.technicalSheet.findMany({
          where: {
            restaurantId,
            archivedAt: null,
            OR: [{ code: name }, { name }],
          },
          select: { id: true, code: true, name: true },
        }),
        this.prisma.productionOrder.findMany({
          where: { restaurantId, archivedAt: null, code: name },
          select: { id: true, code: true },
        }),
        this.prisma.product.findMany({
          where: { restaurantId, archivedAt: null, name },
          select: { id: true, name: true },
        }),
      ]);

    return {
      prefix,
      counts: {
        suppliers: suppliers.length,
        ingredients: ingredients.length,
        yieldCatalogFactors: factors.length,
        technicalSheets: sheets.length,
        productionOrders: orders.length,
        products: products.length,
      },
      samples: {
        suppliers: suppliers.slice(0, 10).map((item) => item.name),
        ingredients: ingredients.slice(0, 10).map((item) => item.name),
        yieldCatalogFactors: factors
          .slice(0, 10)
          .map((item) => `${item.id} — ${item.descricaoOriginal}`),
        technicalSheets: sheets
          .slice(0, 10)
          .map((item) => `${item.code} — ${item.name}`),
        productionOrders: orders.slice(0, 10).map((item) => item.code),
        products: products.slice(0, 10).map((item) => item.name),
      },
    };
  }

  async archive(prefixInput: string, userId: string, restaurantId: string) {
    const prefix = normalizePrefix(prefixInput);
    const name = this.nameFilter(prefix);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const [suppliers, ingredients, factors, sheets, orders, products] =
        await Promise.all([
          tx.supplier.updateMany({
            where: { restaurantId, archivedAt: null, name },
            data: { archivedAt: now, isActive: false },
          }),
          tx.ingredient.updateMany({
            where: { restaurantId, archivedAt: null, name },
            data: { archivedAt: now, isActive: false },
          }),
          tx.yieldCatalogFactor.updateMany({
            where: {
              archivedAt: null,
              OR: [
                { id: { startsWith: prefix, mode: 'insensitive' } },
                { descricaoOriginal: name },
                { metodoOriginal: name },
                { observacao: name },
              ],
            },
            data: { archivedAt: now },
          }),
          tx.technicalSheet.updateMany({
            where: {
              restaurantId,
              archivedAt: null,
              OR: [{ code: name }, { name }],
            },
            data: { archivedAt: now, isActive: false },
          }),
          tx.productionOrder.updateMany({
            where: { restaurantId, archivedAt: null, code: name },
            data: { archivedAt: now },
          }),
          tx.product.updateMany({
            where: { restaurantId, archivedAt: null, name },
            data: { archivedAt: now, isActive: false },
          }),
        ]);

      const counts = {
        suppliers: suppliers.count,
        ingredients: ingredients.count,
        yieldCatalogFactors: factors.count,
        technicalSheets: sheets.count,
        productionOrders: orders.count,
        products: products.count,
      };

      await tx.auditLog.create({
        data: {
          restaurantId,
          userId,
          entity: 'TestCleanup',
          entityId: prefix,
          action: 'ARCHIVE',
          before: {},
          after: { prefix, counts },
        },
      });

      return { prefix, archivedAt: now, counts };
    });
  }
}
