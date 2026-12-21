import { Module } from '@nestjs/common';
import { TechnicalSheetsModule } from '../technical-sheets/technical-sheets.module';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';

@Module({
  imports: [TechnicalSheetsModule],
  providers: [ProductionService],
  controllers: [ProductionController],
})
export class ProductionModule {}
