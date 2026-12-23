// Interface pública do módulo. Outros módulos só podem importar deste arquivo.
export { CurrentIdentity, CurrentScope } from './access/request-context.ts';
export type { MembershipSummary } from './access/memberships.service.ts';
export { AuditService } from './audit/audit.service.ts';
export { TenantsService } from './tenants/tenants.service.ts';
export { PlatformModule } from './platform.module.ts';
