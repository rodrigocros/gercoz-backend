import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private prisma: PrismaService) {}

  async findAll(
    query: { isActive?: boolean; name?: string },
    restaurantId: string,
  ) {
    return this.prisma.supplier.findMany({
      where: {
        restaurantId,
        archivedAt: null,
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(query.name
          ? { name: { contains: query.name, mode: 'insensitive' } }
          : {}),
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string, restaurantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, restaurantId },
    });
    if (!supplier) throw new NotFoundException(`Supplier ${id} not found`);
    return supplier;
  }

  async create(dto: CreateSupplierDto, restaurantId: string) {
    try {
      return await this.prisma.supplier.create({
        data: { ...dto, restaurantId },
      });
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        (error as { code?: string }).code === 'P2002'
      ) {
        throw new ConflictException('Já existe um fornecedor com esse nome');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateSupplierDto, restaurantId: string) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Supplier ${id} not found`);

    return this.prisma.supplier.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string, restaurantId: string) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) throw new NotFoundException(`Supplier ${id} not found`);

    return this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
