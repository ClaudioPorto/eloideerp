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
  AgreementChangeRequest,
  agreementChangeSchema,
  AgreementResponse,
  NewAgreementRequest,
  newAgreementSchema,
} from './agreement.dto.ts';
import {
  type AgreementChange,
  AgreementsService,
  type NewAgreement,
} from './agreements.service.ts';

/** Usa o recurso e as permissões do Financeiro, como os orçamentos. */
@ApiTags('contratos')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, o cliente, o fornecedor ou o contrato não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/agreements')
export class AgreementsController {
  constructor(@Inject(AgreementsService) private readonly agreements: AgreementsService) {}

  /** Contratos e garantias, do mais novo para o mais antigo, com os encerrados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [AgreementResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<AgreementResponse[]> {
    return this.agreements.list(tenantId, companyId);
  }

  /** Cria com o próximo número da empresa. Não muda nada no Financeiro. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewAgreementRequest })
  @ApiCreatedResponse({ type: AgreementResponse })
  @ApiConflictResponse({ description: 'Cliente ou fornecedor arquivado ou `id` já usado' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newAgreementSchema)) data: NewAgreement,
  ): Promise<AgreementResponse> {
    return this.agreements.create({ tenantId, companyId, userId }, data);
  }

  /** Muda só os campos enviados. Renovar é mudar `endDate`; `ended` encerra ou reabre. */
  @Patch(':agreementId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: AgreementChangeRequest })
  @ApiOkResponse({ type: AgreementResponse })
  @ApiConflictResponse({ description: 'Cliente ou fornecedor arquivado' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('agreementId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(agreementChangeSchema)) change: AgreementChange,
  ): Promise<AgreementResponse> {
    return this.agreements.change({ tenantId, companyId, userId }, id, change);
  }
}
