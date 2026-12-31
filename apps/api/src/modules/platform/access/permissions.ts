import type { MembershipRole } from '../../../generated/prisma/enums.ts';
import type { Permission } from '../../../shared/http/access.ts';

/** Permissões de cada papel. O que não está aqui é negado. */
const PERMISSIONS: Record<MembershipRole, ReadonlySet<Permission>> = {
  OWNER: new Set<Permission>([
    'company.read',
    'company.profile.change',
    'financial.read',
    'financial.manage',
    'fiscal.read',
    'fiscal.manage',
    'deletion.request',
    'subscription.manage',
  ]),
  MEMBER: new Set<Permission>(['company.read']),
};

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return PERMISSIONS[role].has(permission);
}
