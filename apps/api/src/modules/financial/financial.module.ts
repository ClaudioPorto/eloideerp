import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { AccountsController } from './accounts/accounts.controller.ts';
import { AccountsService } from './accounts/accounts.service.ts';
import { BankStatementsController } from './bank-statements/bank-statements.controller.ts';
import { BankStatementsService } from './bank-statements/bank-statements.service.ts';
import { CardsController } from './cards/cards.controller.ts';
import { CardsService } from './cards/cards.service.ts';
import { InvoicesService } from './cards/invoices.service.ts';
import { CashFlowController } from './cash-flow/cash-flow.controller.ts';
import { CashFlowService } from './cash-flow/cash-flow.service.ts';
import { CategoriesController } from './categories/categories.controller.ts';
import { CategoriesService } from './categories/categories.service.ts';
import { ContactsController } from './contacts/contacts.controller.ts';
import { ContactsService } from './contacts/contacts.service.ts';
import { EntriesController } from './entries/entries.controller.ts';
import { EntriesService } from './entries/entries.service.ts';
import { RecurringTitlesController } from './recurring/recurring-titles.controller.ts';
import { RecurringTitlesService } from './recurring/recurring-titles.service.ts';
import { ResultController } from './result/result.controller.ts';
import { ResultService } from './result/result.service.ts';
import { SearchController } from './search/search.controller.ts';
import { SearchService } from './search/search.service.ts';
import { SalesService } from './sales/sales.service.ts';
import { TransfersController } from './transfers/transfers.controller.ts';
import { TransfersService } from './transfers/transfers.service.ts';
import { TitleEditsService } from './titles/title-edits.service.ts';
import { TitlesController } from './titles/titles.controller.ts';
import { TitlesService } from './titles/titles.service.ts';

@Module({
  imports: [EnterpriseModule, PlatformModule],
  controllers: [
    AccountsController,
    BankStatementsController,
    CardsController,
    CategoriesController,
    ContactsController,
    EntriesController,
    RecurringTitlesController,
    TitlesController,
    TransfersController,
    CashFlowController,
    ResultController,
    SearchController,
  ],
  providers: [
    AccountsService,
    BankStatementsService,
    CardsService,
    CategoriesService,
    InvoicesService,
    ContactsService,
    EntriesService,
    RecurringTitlesService,
    TitleEditsService,
    TitlesService,
    TransfersService,
    CashFlowService,
    ResultService,
    SalesService,
    SearchService,
  ],
  exports: [
    CategoriesService,
    ContactsService,
    RecurringTitlesService,
    ResultService,
    SalesService,
  ],
})
export class FinancialModule {}
