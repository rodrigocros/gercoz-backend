import { Module } from '@nestjs/common';
import { TechnicalSheetsController } from './technical-sheets.controller';
import { TechnicalSheetsService } from './technical-sheets.service';

@Module({
  providers: [TechnicalSheetsService],
  controllers: [TechnicalSheetsController],
  exports: [TechnicalSheetsService],
})
export class TechnicalSheetsModule {}
