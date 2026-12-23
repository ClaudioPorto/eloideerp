import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '../../../shared/config/config.ts';
import { ACCESS_LEVEL, type AccessLevel } from '../../../shared/http/access.ts';
import { IdentityProvider } from '../../identity/index.ts';
import { MembershipsService } from './memberships.service.ts';
import type { RequestWithAccess } from './request-context.ts';
import { selectScope } from './select-scope.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Vale para todas as rotas, inclusive as de identidade. Sem `@Access`, exige sessão e vínculo com um tenant. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithAccess>();
    const { origin } = request.headers;
    // Impede que outro site grave dados usando o cookie de quem está conectado.
    if (origin && origin !== this.config.WEB_ORIGIN && !SAFE_METHODS.has(request.method)) {
      throw new ForbiddenException('Origem não permitida.');
    }

    const level =
      this.reflector.getAllAndOverride<AccessLevel | undefined>(ACCESS_LEVEL, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'tenant';
    if (level === 'public') return true;

    const identity = await this.identity.authenticate(request.headers);
    if (!identity) throw new UnauthorizedException('Entre na sua conta para continuar.');
    request.identity = identity;
    if (level === 'user') return true;

    const memberships = await this.memberships.listForUser(identity.userId);
    const scope = selectScope(memberships, identity.activeTenantId);
    if (!scope) throw new ForbiddenException('Escolha uma empresa a que você tenha acesso.');
    request.scope = scope;
    return true;
  }
}
