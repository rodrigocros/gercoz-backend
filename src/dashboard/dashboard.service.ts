import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import {
  calculateRecipeCost,
  type RecipeCostItem,
} from '../products/products.service';

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export type DashboardClassification = 'ALTO' | 'MEDIO' | 'BAIXO' | 'SEM_CUSTO';

export interface ProductMetrics {
  id: string;
  name: string;
  categoryName: string;
  costPrice: number;
  salePrice: number;
  margin: number;
  marginPct: number;
  roi: number;
  classification: DashboardClassification;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private classify(marginPct: number): Exclude<DashboardClassification, 'SEM_CUSTO'> {
    if (marginPct >= 50) return 'ALTO';
    if (marginPct >= 30) return 'MEDIO';
    return 'BAIXO';
  }

  private computeMetrics(product: {
    id: string;
    name: string;
    salePrice: Prisma.Decimal | number;
    category?: { name: string } | null;
    recipeItems: RecipeCostItem[];
  }): ProductMetrics {
    const costPrice = calculateRecipeCost(product.recipeItems);
    const salePrice = round2(Number(product.salePrice));
    const margin = round2(salePrice - costPrice);
    const marginPct = salePrice > 0 ? (margin / salePrice) * 100 : 0;
    const roi = costPrice > 0 ? (margin / costPrice) * 100 : 0;
    const classification: DashboardClassification =
      costPrice <= 0 ? 'SEM_CUSTO' : this.classify(marginPct);

    return {
      id: product.id,
      name: product.name,
      categoryName: product.category?.name ?? 'Sem Categoria',
      costPrice,
      salePrice,
      margin,
      marginPct,
      roi,
      classification,
    };
  }

  async getAllProducts(restaurantId: string): Promise<ProductMetrics[]> {
    const products = await this.prisma.product.findMany({
      where: { isActive: true, archivedAt: null, restaurantId },
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
      orderBy: { name: 'asc' },
    });
    return products.map((p) => this.computeMetrics(p));
  }

  async getOneProduct(
    id: string,
    restaurantId: string,
  ): Promise<ProductMetrics> {
    const product = await this.prisma.product.findFirst({
      where: { id, restaurantId },
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return this.computeMetrics(product);
  }

  async getSummary(restaurantId: string) {
    const metrics = await this.getAllProducts(restaurantId);
    const withCost = metrics.filter((m) => m.costPrice > 0);
    const avgMarginPct =
      withCost.reduce((s, m) => s + m.marginPct, 0) / (withCost.length || 1);
    const avgRoi =
      withCost.reduce((s, m) => s + m.roi, 0) / (withCost.length || 1);
    const sorted = [...withCost].sort((a, b) => b.margin - a.margin);

    const ingredients = await this.prisma.ingredient.findMany({
      where: { isActive: true, archivedAt: null, restaurantId },
    });
    const lowStock = ingredients.filter(
      (i) => Number(i.stock) <= Number(i.minStock),
    );

    const stockAlerts = lowStock.map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.name,
      unit: ingredient.unit,
      stock: Number(ingredient.stock),
      minStock: Number(ingredient.minStock),
    }));

    return {
      totalProducts: metrics.length,
      noCostCount: metrics.length - withCost.length,
      avgMarginPct: +avgMarginPct.toFixed(2),
      avgRoi: +avgRoi.toFixed(2),
      highMarginCount: withCost.filter((m) => m.classification === 'ALTO')
        .length,
      mediumMarginCount: withCost.filter((m) => m.classification === 'MEDIO')
        .length,
      lowMarginCount: withCost.filter((m) => m.classification === 'BAIXO')
        .length,
      mostProfitableProduct: sorted[0]
        ? { name: sorted[0].name, margin: sorted[0].margin, roi: sorted[0].roi }
        : null,
      leastProfitableProduct: sorted[sorted.length - 1]
        ? {
            name: sorted[sorted.length - 1].name,
            margin: sorted[sorted.length - 1].margin,
            roi: sorted[sorted.length - 1].roi,
          }
        : null,
      stockAlerts,
      ingredientsLowStock: stockAlerts,
    };
  }

  async getTopProfitable(restaurantId: string): Promise<ProductMetrics[]> {
    const metrics = await this.getAllProducts(restaurantId);
    return metrics
      .filter((m) => m.costPrice > 0)
      .sort((a, b) => b.margin - a.margin)
      .slice(0, 5);
  }

  async getLowMargin(restaurantId: string): Promise<ProductMetrics[]> {
    const metrics = await this.getAllProducts(restaurantId);
    return metrics.filter((m) => m.costPrice > 0 && m.marginPct < 30);
  }
}
