import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsString } from 'class-validator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TestCleanupService } from './test-cleanup.service';

class ArchiveTestRecordsDto {
  @IsString({ message: 'Informe o prefixo dos registros de teste' })
  prefix: string;
}

@Controller('test-cleanup')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN)
export class TestCleanupController {
  constructor(private readonly service: TestCleanupService) {}

  @Get('preview')
  preview(
    @Query('prefix') prefix: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.service.preview(prefix, user.restaurantId);
  }

  @Post('archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @Body() dto: ArchiveTestRecordsDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.service.archive(dto.prefix, user.userId, user.restaurantId);
  }
}
