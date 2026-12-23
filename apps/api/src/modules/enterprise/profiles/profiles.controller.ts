import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { newProfileSchema, NewProfileRequest, ProfileResponse } from './profile.dto.ts';
import { type NewProfile, ProfilesService } from './profiles.service.ts';

@ApiTags('empresa')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({ description: 'Sem acesso ao tenant ou sem o papel exigido' })
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@Controller('companies/:companyId/profiles')
export class ProfilesController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  /** Perfis da empresa, do mais recente para o mais antigo. */
  @Get()
  @ApiOkResponse({ type: [ProfileResponse] })
  history(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ProfileResponse[]> {
    return this.profiles.history(scope.tenantId, companyId);
  }

  /** Registra uma mudança, como a de MEI para ME, e devolve o histórico. Só para o dono. */
  @Post()
  @ApiBody({ type: NewProfileRequest })
  @ApiCreatedResponse({ type: [ProfileResponse] })
  @ApiBadRequestResponse({ description: 'Dados inválidos ou incompatíveis entre si' })
  @ApiConflictResponse({ description: 'A data não é posterior ao início do perfil em aberto' })
  async change(
    @CurrentIdentity() identity: Identity,
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newProfileSchema)) data: NewProfile,
  ): Promise<ProfileResponse[]> {
    if (scope.role !== 'OWNER') {
      throw new ForbiddenException('Só o dono da conta pode mudar o perfil da empresa.');
    }
    const { tenantId } = scope;
    await this.profiles.change({ tenantId, companyId, userId: identity.userId }, data);
    return this.profiles.history(tenantId, companyId);
  }
}
