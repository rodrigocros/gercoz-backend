import { Module } from '@nestjs/common';
import { TechnicalSheetsModule } from '../technical-sheets/technical-sheets.module';
import { StockModule } from '../stock/stock.module';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';

@Module({
  imports: [TechnicalSheetsModule, StockModule],
  providers: [ProductionService],
  controllers: [ProductionController],
})
export class ProductionModule {}
