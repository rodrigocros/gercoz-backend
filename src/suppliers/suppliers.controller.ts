import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@prisma/client';

@Controller('suppliers')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class SuppliersController {
  constructor(private suppliersService: SuppliersService) {}

  @Get()
  async findAll(
    @Query() query: { isActive?: string; name?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    const isActive = query.isActive !== undefined ? query.isActive === 'true' : undefined;
    return this.suppliersService.findAll({ isActive, name: query.name }, user.restaurantId);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.suppliersService.findOne(id, user.restaurantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateSupplierDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.suppliersService.create(dto, user.restaurantId);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.suppliersService.update(id, dto, user.restaurantId);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.suppliersService.remove(id, user.restaurantId);
  }
}
