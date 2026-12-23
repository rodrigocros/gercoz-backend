import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Unit } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { convertQuantity } from '../technical-sheets/calculation/units';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export interface ProductMetrics {
  id: string;
  name: string;
  description?: string;
  categoryId?: string;
  categoryName: string;
  costPrice: number;
  salePrice: number;
  preparationTime: number;
  isActive: boolean;
  margin: number;
  marginPct: number;
  roi: number;
  recipeItems: { ingredientId: string; quantity: number; unit: string }[];
}


const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const round4 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10000) / 10000;

export interface RecipeCostItem {
  quantity: Prisma.Decimal | number;
  unit?: string | null;
  ingredient: { costPrice: Prisma.Decimal | number; unit?: string | null };
}

const itemBaseQuantity = (item: RecipeCostItem): number => {
  const quantity = Number(item.quantity);
  if (!item.unit || !item.ingredient.unit) return round4(quantity);
  try {
    return round4(
      convertQuantity(
        quantity,
        item.unit as Unit,
        item.ingredient.unit as Unit,
      ),
    );
  } catch {
    return round4(quantity);
  }
};

export const calculateRecipeCost = (items: RecipeCostItem[]): number =>
  round2(
    items.reduce(
      (sum, item) =>
        sum + itemBaseQuantity(item) * Number(item.ingredient.costPrice),
      0,
    ),
  );

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async computeCost(productId: string, restaurantId: string): Promise<number> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, restaurantId },
      include: { recipeItems: { include: { ingredient: true } } },
    });
    if (!product) throw new NotFoundException(`Product ${productId} not found`);
    return calculateRecipeCost(product.recipeItems);
  }

  private calcMetrics(product: {
    id: string;
    name: string;
    description?: string | null;
    categoryId?: string | null;
    salePrice: Prisma.Decimal | number;
    preparationTime: number;
    category?: { name: string } | null;
    isActive?: boolean;
    recipeItems: {
      ingredientId: string;
      quantity: Prisma.Decimal | number;
      unit: string;
      ingredient: { costPrice: Prisma.Decimal | number; unit?: string | null };
    }[];
  }): ProductMetrics {
    const costPrice = calculateRecipeCost(product.recipeItems);
    const salePrice = round2(Number(product.salePrice));
    const margin = round2(salePrice - costPrice);
    const marginPct = salePrice > 0 ? (margin / salePrice) * 100 : 0;
    const roi = costPrice > 0 ? (margin / costPrice) * 100 : 0;
    return {
      id: product.id,
      name: product.name,
      description: product.description ?? undefined,
      categoryId: product.categoryId ?? undefined,
      categoryName: product.category?.name ?? 'Sem Categoria',
      costPrice,
      salePrice,
      preparationTime: product.preparationTime,
      isActive: product.isActive ?? true,
      margin,
      marginPct,
      roi,
      recipeItems: product.recipeItems.map((item) => ({
        ingredientId: item.ingredientId,
        quantity: Number(item.quantity),
        unit: item.unit,
      })),
    };
  }

  async findAll(restaurantId: string): Promise<ProductMetrics[]> {
    const products = await this.prisma.product.findMany({
      where: { archivedAt: null, restaurantId },
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
      orderBy: { name: 'asc' },
    });
    return products.map((p) => this.calcMetrics(p));
  }

  async findOne(id: string, restaurantId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, restaurantId },
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  async getTechnicalSheet(id: string, restaurantId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, restaurantId },
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
    });
    if (!product) throw new NotFoundException(`Product ${id} not found`);

    const ingredients = product.recipeItems.map((item) => {
      const unitCost = Number(item.ingredient.costPrice);
      const quantity = itemBaseQuantity(item);
      const partialCost = round2(quantity * unitCost);
      return {
        name: item.ingredient.name,
        quantity,
        unit: item.ingredient.unit ?? item.unit,
        unitCost,
        partialCost,
      };
    });

    const totalCost = round2(ingredients.reduce((s, i) => s + i.partialCost, 0));
    const salePrice = round2(Number(product.salePrice));
    const margin = round2(salePrice - totalCost);
    const marginPct = salePrice > 0 ? (margin / salePrice) * 100 : 0;
    const roi = totalCost > 0 ? (margin / totalCost) * 100 : 0;

    return {
      name: product.name,
      categoryName: product.category?.name ?? 'Sem Categoria',
      preparationTime: product.preparationTime,
      description: product.description,
      ingredients,
      totalCost,
      salePrice,
      margin,
      marginPct,
      roi,
    };
  }

  async create(dto: CreateProductDto, restaurantId: string) {
    const { recipeItems, isActive: _ignoredIsActive, ...productData } = dto;
    void _ignoredIsActive;
    return this.prisma.$transaction(async (tx) => {
      return tx.product.create({
        data: {
          ...productData,
          isActive: false,
          restaurantId,
          recipeItems: {
            create: recipeItems.map((item) => ({
              ingredientId: item.ingredientId,
              quantity: item.quantity,
              unit: item.unit,
            })),
          },
        },
        include: {
          category: true,
          recipeItems: { include: { ingredient: true } },
        },
      });
    });
  }

  async update(id: string, dto: UpdateProductDto, restaurantId: string) {
    const existing = await this.prisma.product.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Product ${id} not found`);

    const { recipeItems, ...productData } = dto;

    if (recipeItems !== undefined) {
      return this.prisma.$transaction(async (tx) => {
        await tx.recipeItem.deleteMany({ where: { productId: id } });
        return tx.product.update({
          where: { id },
          data: {
            ...productData,
            recipeItems: {
              create: recipeItems.map((item) => ({
                ingredientId: item.ingredientId,
                quantity: item.quantity,
                unit: item.unit,
              })),
            },
          },
          include: {
            category: true,
            recipeItems: { include: { ingredient: true } },
          },
        });
      });
    }

    return this.prisma.product.update({
      where: { id },
      data: productData,
      include: {
        category: true,
        recipeItems: { include: { ingredient: true } },
      },
    });
  }

  async remove(id: string, restaurantId: string) {
    const existing = await this.prisma.product.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Product ${id} not found`);
    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
