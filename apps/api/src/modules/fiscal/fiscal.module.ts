import { Module } from '@nestjs/common';
import { CommercialModule } from '../commercial/index.ts';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { FiscalDocumentsController } from './documents/fiscal-documents.controller.ts';
import { FiscalDocumentsService } from './documents/fiscal-documents.service.ts';
import { GrossRevenueController } from './gross-revenue/gross-revenue.controller.ts';
import { GrossRevenueService } from './gross-revenue/gross-revenue.service.ts';
import { ObligationsController } from './obligations/obligations.controller.ts';
import { ObligationsService } from './obligations/obligations.service.ts';

@Module({
  imports: [CommercialModule, EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [FiscalDocumentsController, GrossRevenueController, ObligationsController],
  providers: [FiscalDocumentsService, GrossRevenueService, ObligationsService],
})
export class FiscalModule {}
