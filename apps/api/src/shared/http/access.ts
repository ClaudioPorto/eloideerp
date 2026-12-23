import { SetMetadata } from '@nestjs/common';

/**
 * Exigência de uma rota:
 * - `public`: qualquer pessoa;
 * - `user`: sessão válida, com ou sem tenant;
 * - `tenant`: sessão válida e vínculo atual com um tenant.
 */
export type AccessLevel = 'public' | 'user' | 'tenant';

export const ACCESS_LEVEL = 'eloide:access-level';

/** Rotas sem esta declaração exigem `tenant`, o nível mais restrito. */
export const Access = (level: AccessLevel) => SetMetadata(ACCESS_LEVEL, level);
