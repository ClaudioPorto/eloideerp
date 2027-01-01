import { Module } from '@nestjs/common';
import { EnterpriseModule } from '../enterprise/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { ContractController } from './contract/contract.controller.ts';
import { ContractService } from './contract/contract.service.ts';
import { CustomersController } from './customers/customers.controller.ts';
import { CustomersService } from './customers/customers.service.ts';
import { PaymentGateway } from './payments/payment-gateway.ts';
import { StripeGateway } from './payments/stripe-gateway.ts';
import { OffersController } from './plans/offers.controller.ts';
import { PlansController } from './plans/plans.controller.ts';
import { PlansService } from './plans/plans.service.ts';
import { StripeNoticesController } from './subscriptions/stripe-notices.controller.ts';
import { SubscriptionsController } from './subscriptions/subscriptions.controller.ts';
import { SubscriptionsService } from './subscriptions/subscriptions.service.ts';

@Module({
  imports: [EnterpriseModule, PlatformModule],
  controllers: [
    ContractController,
    CustomersController,
    OffersController,
    PlansController,
    StripeNoticesController,
    SubscriptionsController,
  ],
  providers: [
    ContractService,
    CustomersService,
    PlansService,
    SubscriptionsService,
    { provide: PaymentGateway, useClass: StripeGateway },
  ],
})
export class BillingModule {}
