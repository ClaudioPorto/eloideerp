import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { GrossRevenueController } from './gross-revenue/gross-revenue.controller.ts';
import { GrossRevenueService } from './gross-revenue/gross-revenue.service.ts';

@Module({
  imports: [EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [GrossRevenueController],
  providers: [GrossRevenueService],
})
export class FiscalModule {}
