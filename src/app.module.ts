import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { CommonModule } from './common/common.module';
import { DecimalInterceptor } from './common/decimal.interceptor';
import { AuthModule } from './auth/auth.module';
import { RestaurantsModule } from './restaurants/restaurants.module';
import { IngredientsModule } from './ingredients/ingredients.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { ProductsModule } from './products/products.module';
import { CategoriesModule } from './categories/categories.module';
import { MenuModule } from './menu/menu.module';
import { OrdersModule } from './orders/orders.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { TechnicalSheetsModule } from './technical-sheets/technical-sheets.module';
import { YieldsModule } from './yields/yields.module';
import { ProductionModule } from './production/production.module';
import { DeviationsModule } from './deviations/deviations.module';
import { StockModule } from './stock/stock.module';
import { PurchaseInvoicesModule } from './purchase-invoices/purchase-invoices.module';
import { TestCleanupModule } from './test-cleanup/test-cleanup.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    CommonModule,
    AuthModule,
    RestaurantsModule,
    IngredientsModule,
    SuppliersModule,
    ProductsModule,
    CategoriesModule,
    MenuModule,
    OrdersModule,
    DashboardModule,
    TechnicalSheetsModule,
    YieldsModule,
    ProductionModule,
    DeviationsModule,
    StockModule,
    PurchaseInvoicesModule,
    TestCleanupModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: DecimalInterceptor,
    },
  ],
})
export class AppModule {}
