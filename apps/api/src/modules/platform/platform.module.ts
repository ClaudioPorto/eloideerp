import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IdentityModule } from '../identity/index.ts';
import { AuditService } from './audit/audit.service.ts';
import { CapabilitiesService } from './access/capabilities.service.ts';
import { AccessGuard } from './access/access.guard.ts';
import { PlatformAdminsService } from './access/platform-admins.service.ts';
import { MeController } from './access/me.controller.ts';
import { MembershipsService } from './access/memberships.service.ts';
import { TenantsService } from './tenants/tenants.service.ts';
import { HealthController } from './health/health.controller.ts';

@Module({
  imports: [IdentityModule],
  controllers: [HealthController, MeController],
  providers: [
    AuditService,
    CapabilitiesService,
    TenantsService,
    MembershipsService,
    PlatformAdminsService,
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [AuditService, CapabilitiesService, MembershipsService, TenantsService],
})
export class PlatformModule {}
