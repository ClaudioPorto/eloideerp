import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { FinancialModule } from '../financial/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { ProductsController } from './products/products.controller.ts';
import { ProductsService } from './products/products.service.ts';
import { QuotesController } from './quotes/quotes.controller.ts';
import { QuotesService } from './quotes/quotes.service.ts';

@Module({
  imports: [EnterpriseModule, FinancialModule, PlatformModule],
  controllers: [ProductsController, QuotesController],
  providers: [ProductsService, QuotesService],
})
export class CommercialModule {}
