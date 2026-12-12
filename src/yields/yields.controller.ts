import {
  BadRequestException,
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
import { FactorStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AggregateTrialsDto } from './dto/aggregate-trials.dto';
import { CreateFactorFromTrialsDto } from './dto/create-factor-from-trials.dto';
import { CreateYieldFactorDto } from './dto/create-yield-factor.dto';
import { CreateYieldTrialDto } from './dto/create-yield-trial.dto';
import { UpdateYieldFactorDto } from './dto/update-yield-factor.dto';
import { YieldsService } from './yields.service';

@Controller('yields')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class YieldsController {
  constructor(private readonly yieldsService: YieldsService) {}

  @Get('factors')
  async findFactors(
    @Query() query: { ingredientId?: string; status?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.findFactors(
      {
        ingredientId: query.ingredientId,
        status: this.parseStatus(query.status),
      },
      user.restaurantId,
    );
  }

  @Post('factors')
  @HttpCode(HttpStatus.CREATED)
  async createFactor(
    @Body() dto: CreateYieldFactorDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.yieldsService.createFactor(dto, user.userId, user.restaurantId);
  }

  @Post('factors/from-trials')
  @HttpCode(HttpStatus.CREATED)
  async createFactorFromTrials(
    @Body() dto: CreateFactorFromTrialsDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.yieldsService.createFactorFromTrials(
      dto,
      user.userId,
      user.restaurantId,
    );
  }

  @Patch('factors/:id')
  async updateFactor(
    @Param('id') id: string,
    @Body() dto: UpdateYieldFactorDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.updateFactor(id, dto, user.restaurantId);
  }

  @Post('factors/:id/approve')
  @HttpCode(HttpStatus.OK)
  async approveFactor(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.yieldsService.approveFactor(id, user.userId, user.restaurantId);
  }

  @Delete('factors/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deactivateFactor(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.deactivateFactor(id, user.restaurantId);
  }

  @Get('trials')
  async findTrials(
    @Query() query: { sheetRevisionId?: string; ingredientId?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.findTrials(
      {
        sheetRevisionId: query.sheetRevisionId,
        ingredientId: query.ingredientId,
      },
      user.restaurantId,
    );
  }

  @Post('trials')
  @HttpCode(HttpStatus.CREATED)
  async createTrial(
    @Body() dto: CreateYieldTrialDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.createTrial(dto, user.restaurantId);
  }

  @Post('trials/aggregate')
  @HttpCode(HttpStatus.OK)
  async aggregateTrials(
    @Body() dto: AggregateTrialsDto,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.aggregateTrials(dto, user.restaurantId);
  }

  @Get('trials/:id')
  async findTrial(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.yieldsService.findTrial(id, user.restaurantId);
  }

  private parseStatus(status?: string): FactorStatus | undefined {
    if (status === undefined || status === '') return undefined;
    if (!Object.values(FactorStatus).includes(status as FactorStatus)) {
      throw new BadRequestException('Status de fator inválido');
    }
    return status as FactorStatus;
  }
}
