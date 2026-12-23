import { Module } from '@nestjs/common';
import { DeviationsController } from './deviations.controller';
import { DeviationsService } from './deviations.service';
import { StockModule } from '../stock/stock.module';

@Module({
  imports: [StockModule],
  controllers: [DeviationsController],
  providers: [DeviationsService],
})
export class DeviationsModule {}
