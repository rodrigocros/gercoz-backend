import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StockMovementType, UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { StockService } from './stock.service';

@Controller('stock-movements')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get()
  async list(
    @Query()
    query: {
      ingredientId?: string;
      type?: string;
      from?: string;
      to?: string;
      limit?: string;
    },
    @CurrentUser() user: { restaurantId: string },
  ) {
    const type = this.parseType(query.type);
    const from = this.parseDate(query.from, 'from');
    const to = this.parseDate(query.to, 'to');
    const limit =
      query.limit !== undefined && query.limit !== ''
        ? Number(query.limit)
        : undefined;
    if (limit !== undefined && !Number.isFinite(limit)) {
      throw new BadRequestException('Limite inválido');
    }

    return this.stockService.list(user.restaurantId, {
      ingredientId: query.ingredientId || undefined,
      type,
      from,
      to,
      limit,
    });
  }

  private parseType(value?: string): StockMovementType | undefined {
    if (value === undefined || value === '') return undefined;
    if (
      !Object.values(StockMovementType).includes(value as StockMovementType)
    ) {
      throw new BadRequestException('Tipo de movimentação inválido');
    }
    return value as StockMovementType;
  }

  private parseDate(
    value: string | undefined,
    field: string,
  ): Date | undefined {
    if (value === undefined || value === '') return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`Data inválida (${field})`);
    }
    return date;
  }
}
