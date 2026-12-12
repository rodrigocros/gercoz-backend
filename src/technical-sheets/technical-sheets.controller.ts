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
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CalculateDto } from './dto/calculate.dto';
import { CreateRevisionDto } from './dto/create-revision.dto';
import { CreateTechnicalSheetDto } from './dto/create-technical-sheet.dto';
import { UpdateRevisionDto } from './dto/update-revision.dto';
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

  @Post('calculate')
  @HttpCode(HttpStatus.OK)
  async calculate(
    @Body() dto: CalculateDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.calculate(dto, user.restaurantId);
  }

  @Get('revisions/approved')
  async findApprovedRevisions(@CurrentUser() user: { restaurantId: string }) {
    return this.technicalSheetsService.findApprovedRevisions(user.restaurantId);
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

  @Get(':id/revisions')
  async listRevisions(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.listRevisions(id, user.restaurantId);
  }

  @Post(':id/revisions')
  @HttpCode(HttpStatus.CREATED)
  async createRevision(
    @Param('id') id: string,
    @Body() dto: CreateRevisionDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.technicalSheetsService.createRevision(
      id,
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Get(':id/revisions/:revisionId')
  async getRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.getRevision(
      id,
      revisionId,
      user.restaurantId,
    );
  }

  @Get(':id/revisions/:revisionId/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @Query('format') format: string | undefined,
    @CurrentUser() user: { restaurantId: string },
  ) {
    if (format !== undefined && format !== 'csv') {
      throw new BadRequestException('Formato de exportação não suportado');
    }

    return this.technicalSheetsService.exportCsv(
      id,
      revisionId,
      user.restaurantId,
    );
  }

  @Patch(':id/revisions/:revisionId')
  async updateRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @Body() dto: UpdateRevisionDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.updateRevision(
      id,
      revisionId,
      dto,
      user.restaurantId,
    );
  }

  @Post(':id/revisions/:revisionId/submit')
  @HttpCode(HttpStatus.OK)
  async submitRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.technicalSheetsService.submitRevision(
      id,
      revisionId,
      user.restaurantId,
    );
  }

  @Post(':id/revisions/:revisionId/approve')
  @HttpCode(HttpStatus.OK)
  async approveRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.technicalSheetsService.approveRevision(
      id,
      revisionId,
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
