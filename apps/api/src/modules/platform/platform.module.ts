import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IdentityModule } from '../identity/index.ts';
import { AccessGuard } from './access/access.guard.ts';
import { MeController } from './access/me.controller.ts';
import { MembershipsService } from './access/memberships.service.ts';
import { TenantsService } from './tenants/tenants.service.ts';
import { HealthController } from './health/health.controller.ts';

@Module({
  imports: [IdentityModule],
  controllers: [HealthController, MeController],
  providers: [TenantsService, MembershipsService, { provide: APP_GUARD, useClass: AccessGuard }],
  exports: [TenantsService],
})
export class PlatformModule {}
