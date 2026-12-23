import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { CompaniesController } from './companies/companies.controller.ts';
import { CompaniesService } from './companies/companies.service.ts';

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [CompaniesController],
  providers: [CompaniesService],
})
export class EnterpriseModule {}
