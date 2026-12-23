import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateYieldCatalogFactorDto } from './dto/create-yield-catalog-factor.dto';
import { UpdateYieldCatalogFactorDto } from './dto/update-yield-catalog-factor.dto';
import { YieldsService } from './yields.service';

@Controller('yields')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class YieldsController {
  constructor(private readonly yieldsService: YieldsService) {}

  @Get('catalog/meta')
  async catalogMeta() {
    return this.yieldsService.getCatalogMetadata();
  }

  @Get('catalog')
  async findCatalog(
    @Query()
    query: {
      categoryId?: string;
      foodId?: string;
      methodId?: string;
      factorTypeId?: string;
      search?: string;
      ids?: string;
      page?: string;
      pageSize?: string;
    },
  ) {
    return this.yieldsService.findCatalogFactors(query);
  }

  @Post('catalog')
  @HttpCode(HttpStatus.CREATED)
  async createCatalogFactor(@Body() dto: CreateYieldCatalogFactorDto) {
    return this.yieldsService.createCatalogFactor(dto);
  }

  @Patch('catalog/:id')
  async updateCatalogFactor(
    @Param('id') id: string,
    @Body() dto: UpdateYieldCatalogFactorDto,
  ) {
    return this.yieldsService.updateCatalogFactor(id, dto);
  }

  @Delete('catalog/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCatalogFactor(@Param('id') id: string) {
    await this.yieldsService.deleteCatalogFactor(id);
  }
}
