import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { AgreementsController } from './agreements/agreements.controller.ts';
import { AgreementsService } from './agreements/agreements.service.ts';
import { AppointmentsController } from './appointments/appointments.controller.ts';
import { AppointmentsService } from './appointments/appointments.service.ts';
import { DriverGoalController } from './driving/driver-goal.controller.ts';
import { DriverGoalService } from './driving/driver-goal.service.ts';
import { DriverShiftsController } from './driving/driver-shifts.controller.ts';
import { DriverShiftsService } from './driving/driver-shifts.service.ts';
import { PurchaseInvoicesController } from './invoices/purchase-invoices.controller.ts';
import { PurchaseInvoicesService } from './invoices/purchase-invoices.service.ts';
import { ProfessionalsController } from './professionals/professionals.controller.ts';
import { ProfessionalsService } from './professionals/professionals.service.ts';
import { ProductSuppliersService } from './products/product-suppliers.service.ts';
import { ProductsController } from './products/products.controller.ts';
import { ProductsService } from './products/products.service.ts';
import { RecipesService } from './products/recipes.service.ts';
import { StockMovementsController } from './products/stock-movements.controller.ts';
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
    AgreementsController,
    AppointmentsController,
    DriverGoalController,
    DriverShiftsController,
    ProductsController,
    ProfessionalsController,
    PurchaseInvoicesController,
    PurchaseOrdersController,
    QuotesController,
    StockMovementsController,
    VehiclesController,
  ],
  providers: [
    AgreementsService,
    AppointmentsService,
    DriverGoalService,
    DriverShiftsService,
    ProductSuppliersService,
    ProductsService,
    ProfessionalsService,
    PurchaseInvoicesService,
    PurchaseOrdersService,
    QuotesService,
    RecipesService,
    StockService,
    VehiclesService,
  ],
})
export class CommercialModule {}
