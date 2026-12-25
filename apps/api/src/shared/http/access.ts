import { SetMetadata } from '@nestjs/common';
import type { Capability } from '../../generated/prisma/enums.ts';

/** O que um usuário pode fazer dentro do tenant. Quem tem cada uma está em `permissions.ts`. */
export type Permission =
  | 'company.read'
  | 'company.profile.change'
  | 'financial.read'
  | 'financial.manage'
  | 'fiscal.read'
  | 'fiscal.manage'
  | 'deletion.request';

/**
 * Exigência de uma rota:
 * - `public`: qualquer pessoa;
 * - `user`: sessão válida, com ou sem tenant;
 * - `member`: sessão válida e vínculo atual com um tenant;
 * - permissão e recurso: além do vínculo, o papel precisa ter a permissão, e o tenant precisa
 *   ter o recurso ligado e contratado. `capability: null` é para direitos que a lei garante ao
 *   cliente e que, por isso, não dependem do contrato.
 */
export type AccessRule =
  'public' | 'user' | 'member' | { permission: Permission; capability: Capability | null };

export const ACCESS_RULE = 'eloide:access-rule';

/** Obrigatório em toda rota. Sem esta declaração, o acesso é negado. */
export const Access = (rule: AccessRule) => SetMetadata(ACCESS_RULE, rule);
