import {
  createParamDecorator,
  type ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Identity } from '../../identity/index.ts';
import type { MembershipSummary } from './memberships.service.ts';

/** Preenchido somente pelo AccessGuard. */
export interface RequestWithAccess extends Request {
  identity?: Identity;
  scope?: MembershipSummary;
}

function required(key: 'identity' | 'scope') {
  return (_data: unknown, context: ExecutionContext) => {
    const value = context.switchToHttp().getRequest<RequestWithAccess>()[key];
    if (!value) throw new InternalServerErrorException(`Rota usa "${key}" sem exigir esse acesso.`);
    return value;
  };
}

/** Usuário da sessão. Exige `@Access('user')` ou o nível padrão. */
export const CurrentIdentity = createParamDecorator(required('identity'));

/** Tenant e papel conferidos nesta requisição. Exige o nível padrão. */
export const CurrentScope = createParamDecorator(required('scope'));
