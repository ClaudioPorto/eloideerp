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
import { ACCESS_RULE, type AccessRule } from '../../../shared/http/access.ts';
import { IdentityProvider } from '../../identity/index.ts';
import { CapabilitiesService } from './capabilities.service.ts';
import { MembershipsService } from './memberships.service.ts';
import { PlatformAdminsService } from './platform-admins.service.ts';
import { hasPermission } from './permissions.ts';
import type { RequestWithAccess } from './request-context.ts';
import { selectScope } from './select-scope.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function denied(code: string, message: string): ForbiddenException {
  return new ForbiddenException({ statusCode: 403, code, message });
}

/**
 * Vale para todas as rotas, inclusive as de identidade. Rota sem `@Access` é negada.
 * Permissão, recurso ligado e direito contratual são verificados em separado, e a resposta
 * informa em `code` qual deles faltou.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(CapabilitiesService) private readonly capabilities: CapabilitiesService,
    @Inject(PlatformAdminsService) private readonly admins: PlatformAdminsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithAccess>();
    const { origin } = request.headers;
    // Impede que outro site grave dados usando o cookie de quem está conectado.
    if (origin && origin !== this.config.WEB_ORIGIN && !SAFE_METHODS.has(request.method)) {
      throw new ForbiddenException('Origem não permitida.');
    }

    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) throw denied('ACCESS_NOT_DECLARED', 'Acesso negado.');
    if (rule === 'public') return true;

    const identity = await this.identity.authenticate(request.headers);
    if (!identity) throw new UnauthorizedException('Entre na sua conta para continuar.');
    request.identity = identity;
    if (rule === 'user') return true;
    if (rule === 'platform-admin') {
      if (await this.admins.includes(identity.userId)) return true;
      throw denied('PERMISSION_DENIED', 'Só quem administra o EloideERP tem acesso.');
    }

    const memberships = await this.memberships.listForUser(identity.userId);
    const scope = selectScope(memberships, identity.activeTenantId);
    if (!scope) throw denied('NO_SCOPE', 'Escolha uma empresa a que você tenha acesso.');
    request.scope = scope;
    if (rule === 'member') return true;

    if (!hasPermission(scope.role, rule.permission)) {
      throw denied('PERMISSION_DENIED', 'Seu usuário não tem permissão para isso.');
    }
    if (rule.capability === null) return true;
    const { enabled, entitled } = await this.capabilities.check(scope.tenantId, rule.capability);
    if (!enabled) throw denied('CAPABILITY_DISABLED', 'Este recurso está desligado.');
    if (!entitled) throw denied('NOT_ENTITLED', 'Sua conta não tem direito a este recurso.');
    return true;
  }
}
