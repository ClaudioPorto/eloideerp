import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { type Identity, IdentityProvider } from '../../identity/index.ts';
import { type MembershipSummary, MembershipsService } from './memberships.service.ts';
import { PlatformAdminsService } from './platform-admins.service.ts';
import { CurrentIdentity, CurrentScope } from './request-context.ts';
import { selectScope } from './select-scope.ts';

const ROLES = ['OWNER', 'MEMBER'] as const;

export class ScopeResponse {
  @ApiProperty({ format: 'uuid' })
  tenantId!: string;

  @ApiProperty({ enum: ROLES })
  role!: (typeof ROLES)[number];
}

export class MeResponse {
  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ type: [ScopeResponse] })
  memberships!: ScopeResponse[];

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Nulo quando não há vínculo ou quando é preciso escolher',
  })
  activeTenantId!: string | null;

  @ApiProperty({ description: 'Se administra o EloideERP' })
  isPlatformAdmin!: boolean;
}

export class ActiveTenantRequest {
  @ApiProperty({ format: 'uuid' })
  tenantId!: string;
}

@ApiTags('acesso')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller()
export class MeController {
  constructor(
    @Inject(IdentityProvider) private readonly identity: IdentityProvider,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(PlatformAdminsService) private readonly admins: PlatformAdminsService,
  ) {}

  /** Usuário conectado e seus vínculos. */
  @Get('me')
  @Access('user')
  @ApiOkResponse({ type: MeResponse })
  async me(@CurrentIdentity() identity: Identity): Promise<MeResponse> {
    const [memberships, isPlatformAdmin] = await Promise.all([
      this.memberships.listForUser(identity.userId),
      this.admins.includes(identity.userId),
    ]);
    return {
      name: identity.name,
      email: identity.email,
      memberships,
      activeTenantId: selectScope(memberships, identity.activeTenantId)?.tenantId ?? null,
      isPlatformAdmin,
    };
  }

  /** Escolhe o tenant da sessão. O identificador só é aceito se houver vínculo. */
  @Post('me/active-tenant')
  @Access('user')
  @HttpCode(204)
  @ApiBody({ type: ActiveTenantRequest })
  @ApiNoContentResponse()
  @ApiForbiddenResponse({ description: 'O usuário não tem vínculo com o tenant' })
  async setActiveTenant(
    @CurrentIdentity() identity: Identity,
    @Body('tenantId', ParseUUIDPipe) tenantId: string,
  ): Promise<void> {
    const memberships = await this.memberships.listForUser(identity.userId);
    const allowed = memberships.find((membership) => membership.tenantId === tenantId);
    if (!allowed) throw new ForbiddenException('Você não tem acesso a esta empresa.');
    await this.identity.setActiveTenant(identity.sessionId, allowed.tenantId);
  }

  /** Tenant e papel que valem para as rotas de negócio. */
  @Get('scope')
  @Access('member')
  @ApiOkResponse({ type: ScopeResponse })
  @ApiForbiddenResponse({ description: 'Nenhum tenant disponível ou escolhido' })
  scope(@CurrentScope() scope: MembershipSummary): ScopeResponse {
    return scope;
  }
}
