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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateTechnicalSheetDto } from './dto/create-technical-sheet.dto';
import { UpdateTechnicalSheetDto } from './dto/update-technical-sheet.dto';
import { TechnicalSheetsService } from './technical-sheets.service';

@Controller('technical-sheets')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class TechnicalSheetsController {
  constructor(
    private readonly technicalSheetsService: TechnicalSheetsService,
  ) {}

  @Get()
  async findAll(
    @Query() query: { isActive?: string; name?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    const isActive =
      query.isActive !== undefined ? query.isActive === 'true' : undefined;
    return this.technicalSheetsService.findAll(
      { isActive, name: query.name },
      user.restaurantId,
    );
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.findOne(id, user.restaurantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateTechnicalSheetDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.technicalSheetsService.create(
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateTechnicalSheetDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.update(id, dto, user.restaurantId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deactivate(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.deactivate(id, user.restaurantId);
  }
}
