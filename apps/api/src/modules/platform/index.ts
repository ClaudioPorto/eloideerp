// Interface pública do módulo. Outros módulos só podem importar deste arquivo.
export { CapabilitiesService } from './access/capabilities.service.ts';
export { CurrentIdentity, CurrentScope } from './access/request-context.ts';
export { MembershipsService, type MembershipSummary } from './access/memberships.service.ts';
export { AuditService } from './audit/audit.service.ts';
export { ServerErrorMiddleware } from './health/server-error.middleware.ts';
export { type CustomerRecord, TenantsService } from './tenants/tenants.service.ts';
export { PlatformModule } from './platform.module.ts';
