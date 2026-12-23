import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { PurchaseInvoicesController } from './purchase-invoices.controller';
import { PurchaseInvoicesService } from './purchase-invoices.service';

@Module({
  imports: [StockModule],
  providers: [PurchaseInvoicesService],
  controllers: [PurchaseInvoicesController],
})
export class PurchaseInvoicesModule {}
