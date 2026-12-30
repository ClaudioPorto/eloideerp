import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.ts';
import { PlatformModule } from '../platform/index.ts';
import { ActivitiesController } from './activities/activities.controller.ts';
import { ActivitiesService } from './activities/activities.service.ts';
import { CnpjRegistry, PublicCnpjRegistry } from './activities/cnpj-registry.ts';
import { CompaniesController } from './companies/companies.controller.ts';
import { CompaniesService } from './companies/companies.service.ts';
import { ProfilesController } from './profiles/profiles.controller.ts';
import { ProfilesService } from './profiles/profiles.service.ts';

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [ActivitiesController, CompaniesController, ProfilesController],
  providers: [
    ActivitiesService,
    CompaniesService,
    ProfilesService,
    { provide: CnpjRegistry, useClass: PublicCnpjRegistry },
  ],
  exports: [CompaniesService, ProfilesService],
})
export class EnterpriseModule {}
