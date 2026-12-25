import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { AccountsController } from './accounts/accounts.controller.ts';
import { AccountsService } from './accounts/accounts.service.ts';
import { CashFlowController } from './cash-flow/cash-flow.controller.ts';
import { CashFlowService } from './cash-flow/cash-flow.service.ts';
import { CategoriesController } from './categories/categories.controller.ts';
import { CategoriesService } from './categories/categories.service.ts';
import { EntriesController } from './entries/entries.controller.ts';
import { EntriesService } from './entries/entries.service.ts';
import { ResultController } from './result/result.controller.ts';
import { ResultService } from './result/result.service.ts';
import { TransfersController } from './transfers/transfers.controller.ts';
import { TransfersService } from './transfers/transfers.service.ts';
import { TitlesController } from './titles/titles.controller.ts';
import { TitlesService } from './titles/titles.service.ts';

@Module({
  imports: [EnterpriseModule, PlatformModule],
  controllers: [
    AccountsController,
    CategoriesController,
    EntriesController,
    TitlesController,
    TransfersController,
    CashFlowController,
    ResultController,
  ],
  providers: [
    AccountsService,
    CategoriesService,
    EntriesService,
    TitlesService,
    TransfersService,
    CashFlowService,
    ResultService,
  ],
  exports: [CategoriesService, ResultService],
})
export class FinancialModule {}
