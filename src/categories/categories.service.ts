import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { IsString, IsOptional, IsInt } from 'class-validator';

export class CreateCategoryDto {
  @IsString() name: string;
  @IsOptional() @IsInt() sortOrder?: number;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(restaurantId: string) {
    const categories = await this.prisma.category.findMany({
      where: { restaurantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });

    const seen = new Set<string>();
    return categories
      .map((category) => ({ ...category, name: category.name.trim() }))
      .filter((category) => {
        const key = category.name.toLocaleLowerCase('pt-BR');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  create(dto: CreateCategoryDto, restaurantId: string) {
    return this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        restaurantId,
      },
    });
  }
}
