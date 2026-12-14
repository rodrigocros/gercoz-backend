import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DeviationsService } from './deviations.service';
import { CreateDeviationDto } from './dto/create-deviation.dto';
import { DeviationTransitionDto } from './dto/deviation-transition.dto';
import { ListDeviationsQuery } from './dto/list-deviations.dto';

@Controller('deviations')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class DeviationsController {
  constructor(private readonly service: DeviationsService) {}

  @Get()
  findAll(
    @Query() query: ListDeviationsQuery,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.service.list(query, user.restaurantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreateDeviationDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.service.create(dto, user.userId, user.restaurantId);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.service.findOne(id, user.restaurantId);
  }

  @Post(':id/transition')
  @HttpCode(HttpStatus.OK)
  transition(
    @Param('id') id: string,
    @Body() dto: DeviationTransitionDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.service.transition(id, dto, user.userId, user.restaurantId);
  }
}
