import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { QuotesController } from './quotes/quotes.controller.ts';
import { QuotesService } from './quotes/quotes.service.ts';

@Module({
  imports: [EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [QuotesController],
  providers: [QuotesService],
})
export class CommercialModule {}
