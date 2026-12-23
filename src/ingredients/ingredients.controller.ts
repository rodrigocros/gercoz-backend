import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { IngredientsService } from './ingredients.service';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { StockAdjustmentDto, StockLossDto } from './dto/stock-manual.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@prisma/client';

@Controller('ingredients')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class IngredientsController {
  constructor(private ingredientsService: IngredientsService) {}

  @Get()
  async findAll(
    @Query() query: { isActive?: string; name?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    const isActive =
      query.isActive !== undefined ? query.isActive === 'true' : undefined;
    return this.ingredientsService.findAll(
      { isActive, name: query.name },
      user.restaurantId,
    );
  }

  @Post(':id/stock/adjustment')
  @HttpCode(HttpStatus.CREATED)
  async adjustStock(
    @Param('id') id: string,
    @Body() dto: StockAdjustmentDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.adjustStock(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Post(':id/stock/loss')
  @HttpCode(HttpStatus.CREATED)
  async registerLoss(
    @Param('id') id: string,
    @Body() dto: StockLossDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.registerLoss(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Get(':id/price-history')
  async priceHistory(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.ingredientsService.getPriceHistory(id, user.restaurantId);
  }

  @Post(':id/purchases')
  @HttpCode(HttpStatus.CREATED)
  async createPurchase(
    @Param('id') id: string,
    @Body() dto: CreatePurchaseDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.createPurchase(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Get(':id/purchases')
  async findPurchases(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.ingredientsService.findPurchases(id, user.restaurantId, {
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Delete(':id/purchases/:purchaseId')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePurchase(
    @Param('id') id: string,
    @Param('purchaseId') purchaseId: string,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.removePurchase(
      id,
      purchaseId,
      user.restaurantId,
      user.userId,
    );
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.ingredientsService.findOne(id, user.restaurantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateIngredientDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.create(dto, user.userId, user.restaurantId);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateIngredientDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.ingredientsService.update(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.ingredientsService.remove(id, user.restaurantId);
  }
}
