import type { MembershipSummary } from './memberships.service.ts';

/**
 * Define o tenant da requisição a partir dos vínculos atuais do usuário.
 * Se o vínculo com o tenant escolhido acabou, não troca para outro em silêncio:
 * o usuário gravaria dados na empresa errada sem perceber.
 */
export function selectScope(
  memberships: readonly MembershipSummary[],
  activeTenantId: string | null,
): MembershipSummary | null {
  if (activeTenantId) {
    return memberships.find((membership) => membership.tenantId === activeTenantId) ?? null;
  }
  return memberships.length === 1 ? (memberships[0] ?? null) : null;
}
