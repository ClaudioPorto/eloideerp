import {
  type DynamicModule,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { BillingModule } from './modules/billing/index.ts';
import { CommercialModule } from './modules/commercial/index.ts';
import { EnterpriseModule } from './modules/enterprise/index.ts';
import { FinancialModule } from './modules/financial/index.ts';
import { FiscalModule } from './modules/fiscal/index.ts';
import { PlatformModule, ServerErrorMiddleware } from './modules/platform/index.ts';
import { PrivacyModule } from './modules/privacy/index.ts';
import type { AppConfig } from './shared/config/config.ts';
import { ConfigModule } from './shared/config/config.module.ts';
import { DatabaseModule } from './shared/database/database.module.ts';
import { requestIdMiddleware } from './shared/http/request-id.ts';
import { noStoreMiddleware, requestLogMiddleware } from './shared/http/request-log.ts';
import { MailModule } from './shared/mail/mail.module.ts';

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(requestIdMiddleware, requestLogMiddleware, noStoreMiddleware, ServerErrorMiddleware)
      .forRoutes('{*path}');
  }

  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        DatabaseModule,
        MailModule,
        PlatformModule,
        EnterpriseModule,
        FinancialModule,
        FiscalModule,
        CommercialModule,
        BillingModule,
        PrivacyModule,
      ],
    };
  }
}
