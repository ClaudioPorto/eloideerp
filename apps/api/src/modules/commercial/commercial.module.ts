import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { PurchaseInvoicesController } from './invoices/purchase-invoices.controller.ts';
import { PurchaseInvoicesService } from './invoices/purchase-invoices.service.ts';
import { ProductSuppliersService } from './products/product-suppliers.service.ts';
import { ProductsController } from './products/products.controller.ts';
import { ProductsService } from './products/products.service.ts';
import { RecipesService } from './products/recipes.service.ts';
import { StockService } from './products/stock.service.ts';
import { PurchaseOrdersController } from './purchases/purchase-orders.controller.ts';
import { PurchaseOrdersService } from './purchases/purchase-orders.service.ts';
import { QuotesController } from './quotes/quotes.controller.ts';
import { QuotesService } from './quotes/quotes.service.ts';
import { VehiclesController } from './vehicles/vehicles.controller.ts';
import { VehiclesService } from './vehicles/vehicles.service.ts';

@Module({
  imports: [EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [
    ProductsController,
    PurchaseInvoicesController,
    PurchaseOrdersController,
    QuotesController,
    VehiclesController,
  ],
  providers: [
    ProductSuppliersService,
    ProductsService,
    PurchaseInvoicesService,
    PurchaseOrdersService,
    QuotesService,
    RecipesService,
    StockService,
    VehiclesService,
  ],
})
export class CommercialModule {}
