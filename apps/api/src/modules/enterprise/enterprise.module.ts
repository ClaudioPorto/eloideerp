import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { CompaniesController } from './companies/companies.controller.ts';
import { CompaniesService } from './companies/companies.service.ts';
import { ProfilesController } from './profiles/profiles.controller.ts';
import { ProfilesService } from './profiles/profiles.service.ts';

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [CompaniesController, ProfilesController],
  providers: [CompaniesService, ProfilesService],
  exports: [CompaniesService, ProfilesService],
})
export class EnterpriseModule {}
