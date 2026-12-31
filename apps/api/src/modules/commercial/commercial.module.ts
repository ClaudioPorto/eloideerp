import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { AgreementsController } from './agreements/agreements.controller.ts';
import { AgreementsService } from './agreements/agreements.service.ts';
import { AppointmentsController } from './appointments/appointments.controller.ts';
import { AppointmentsService } from './appointments/appointments.service.ts';
import { CommissionsController } from './commissions/commissions.controller.ts';
import { CommissionsService } from './commissions/commissions.service.ts';
import { HourlyRateController } from './hourly-rate/hourly-rate.controller.ts';
import { HourlyRateService } from './hourly-rate/hourly-rate.service.ts';
import { DriverGoalController } from './driving/driver-goal.controller.ts';
import { DriverGoalService } from './driving/driver-goal.service.ts';
import { DriverShiftsController } from './driving/driver-shifts.controller.ts';
import { DriverShiftsService } from './driving/driver-shifts.service.ts';
import { OwnerPayController } from './owner-pay/owner-pay.controller.ts';
import { OwnerPayService } from './owner-pay/owner-pay.service.ts';
import { SalaryChargesController } from './owner-pay/salary-charges.controller.ts';
import { ProfitGoalController } from './profit/profit-goal.controller.ts';
import { ProfitGoalService } from './profit/profit-goal.service.ts';
import { PurchaseInvoicesController } from './invoices/purchase-invoices.controller.ts';
import { PurchaseInvoicesService } from './invoices/purchase-invoices.service.ts';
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
import { TeamCostsController } from './team-costs/team-costs.controller.ts';
import { TeamCostsService } from './team-costs/team-costs.service.ts';
import { VehiclesController } from './vehicles/vehicles.controller.ts';
import { VehicleBillsService } from './vehicles/vehicle-bills.service.ts';
import { VehiclesService } from './vehicles/vehicles.service.ts';

@Module({
  imports: [EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [
    AgreementsController,
    AppointmentsController,
    CommissionsController,
    DriverGoalController,
    DriverShiftsController,
    OwnerPayController,
    ProductsController,
    ProfitGoalController,
    PurchaseInvoicesController,
    PurchaseOrdersController,
    QuotesController,
    SalaryChargesController,
    StockMovementsController,
    TeamCostsController,
    HourlyRateController,
    VehiclesController,
  ],
  providers: [
    AgreementsService,
    AppointmentsService,
    CommissionsService,
    DriverGoalService,
    DriverShiftsService,
    OwnerPayService,
    ProductSuppliersService,
    ProductsService,
    ProfitGoalService,
    PurchaseInvoicesService,
    PurchaseOrdersService,
    QuotesService,
    RecipesService,
    StockService,
    TeamCostsService,
    HourlyRateService,
    VehicleBillsService,
    VehiclesService,
  ],
})
export class CommercialModule {}
