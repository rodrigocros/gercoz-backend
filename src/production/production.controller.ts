import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProductionStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CloseProductionOrderDto } from './dto/close-production-order.dto';
import { CorrectProductionOrderDto } from './dto/correct-production-order.dto';
import { CreateConsumptionDto } from './dto/create-consumption.dto';
import { CreateControlDto } from './dto/create-control.dto';
import { CreateProductionOrderDto } from './dto/create-production-order.dto';
import { UpdateConsumptionDto } from './dto/update-consumption.dto';
import { UpdateProductionOrderDto } from './dto/update-production-order.dto';
import { ProductionService } from './production.service';

@Controller('production/orders')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
  async findAll(
    @Query() query: { status?: string; from?: string; to?: string },
    @CurrentUser() user: { restaurantId: string; role: UserRole },
  ) {
    return this.productionService.findAll(
      {
        status: this.parseStatus(query.status),
        from: this.parseDate(query.from, 'from'),
        to: this.parseDate(query.to, 'to'),
      },
      user.restaurantId,
      user.role !== UserRole.COOK,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async create(
    @Body() dto: CreateProductionOrderDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.create(dto, user.userId, user.restaurantId);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string; role: UserRole },
  ) {
    return this.productionService.findOne(
      id,
      user.restaurantId,
      user.role !== UserRole.COOK,
    );
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProductionOrderDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.productionService.update(id, dto, user.restaurantId);
  }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async start(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.productionService.start(id, user.restaurantId);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.cancel(id, user.userId, user.restaurantId);
  }

  @Post(':id/consumptions')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async addConsumption(
    @Param('id') id: string,
    @Body() dto: CreateConsumptionDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.addConsumption(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Patch(':id/consumptions/:consumptionId')
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async updateConsumption(
    @Param('id') id: string,
    @Param('consumptionId') consumptionId: string,
    @Body() dto: UpdateConsumptionDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.updateConsumption(
      id,
      consumptionId,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Delete(':id/consumptions/:consumptionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async removeConsumption(
    @Param('id') id: string,
    @Param('consumptionId') consumptionId: string,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.removeConsumption(
      id,
      consumptionId,
      user.userId,
      user.restaurantId,
    );
  }

  @Post(':id/controls')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async addControl(
    @Param('id') id: string,
    @Body() dto: CreateControlDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.productionService.addControl(id, dto, user.restaurantId);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.CHEF)
  async close(
    @Param('id') id: string,
    @Body() dto: CloseProductionOrderDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.close(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Get(':id/export')
  @Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Param('id') id: string,
    @Query('format') format: string | undefined,
    @CurrentUser() user: { restaurantId: string; role: UserRole },
  ) {
    if (format !== undefined && format !== 'csv') {
      throw new BadRequestException('Formato de exportação não suportado');
    }
    return this.productionService.exportCsv(
      id,
      user.restaurantId,
      user.role !== UserRole.COOK,
    );
  }

  @Post(':id/correct')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async correct(
    @Param('id') id: string,
    @Body() dto: CorrectProductionOrderDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.correct(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  private parseStatus(status?: string): ProductionStatus | undefined {
    if (status === undefined || status === '') return undefined;
    if (!Object.values(ProductionStatus).includes(status as ProductionStatus)) {
      throw new BadRequestException('Status de lote inválido');
    }
    return status as ProductionStatus;
  }

  private parseDate(
    value: string | undefined,
    field: string,
  ): Date | undefined {
    if (value === undefined || value === '') return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`Período inválido (${field})`);
    }
    return date;
  }
}
