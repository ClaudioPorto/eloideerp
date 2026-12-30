import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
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
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  NewProfessionalRequest,
  newProfessionalSchema,
  ProfessionalChangeRequest,
  professionalChangeSchema,
  ProfessionalResponse,
} from './professional.dto.ts';
import {
  type NewProfessional,
  type ProfessionalChange,
  ProfessionalsService,
} from './professionals.service.ts';

/** Usa o recurso e as permissões do Financeiro, como a agenda. */
@ApiTags('agenda')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o profissional não existe neste tenant' })
@Controller('companies/:companyId/professionals')
export class ProfessionalsController {
  constructor(@Inject(ProfessionalsService) private readonly professionals: ProfessionalsService) {}

  /** Em ordem alfabética, com os arquivados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [ProfessionalResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ProfessionalResponse[]> {
    return this.professionals.list(tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewProfessionalRequest })
  @ApiCreatedResponse({ type: ProfessionalResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome, ou `id` já usado' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newProfessionalSchema)) data: NewProfessional,
  ): Promise<ProfessionalResponse> {
    return this.professionals.create({ tenantId, companyId, userId }, data);
  }

  /** Muda os dados, arquiva ou reativa. */
  @Patch(':professionalId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ProfessionalChangeRequest })
  @ApiOkResponse({ type: ProfessionalResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('professionalId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(professionalChangeSchema)) data: ProfessionalChange,
  ): Promise<ProfessionalResponse> {
    return this.professionals.change({ tenantId, companyId, userId }, id, data);
  }
}
