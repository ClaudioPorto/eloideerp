import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  CommissionPaymentResponse,
  CommissionsResponse,
  NewCommissionPaymentRequest,
  newCommissionPaymentSchema,
} from './commission.dto.ts';
import { CommissionsService, type NewCommissionPayment } from './commissions.service.ts';

@ApiTags('colaboradores')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o colaborador não existe neste tenant' })
@Controller('companies/:companyId/collaborators/:collaboratorId')
export class CommissionsController {
  constructor(@Inject(CommissionsService) private readonly commissions: CommissionsService) {}

  /** O que falta pagar pelos serviços concluídos na agenda e o que já foi pago. */
  @Get('commissions')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: CommissionsResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
  ): Promise<CommissionsResponse> {
    return this.commissions.get(tenantId, companyId, collaboratorId);
  }

  /** Paga as comissões dos serviços escolhidos e registra a despesa. */
  @Post('commission-payments')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewCommissionPaymentRequest })
  @ApiCreatedResponse({ type: CommissionPaymentResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'As comissões mudaram ou já foram pagas' })
  pay(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
    @Body(new ZodBodyPipe(newCommissionPaymentSchema)) data: NewCommissionPayment,
  ): Promise<CommissionPaymentResponse> {
    return this.commissions.pay({ tenantId, companyId, userId }, collaboratorId, data);
  }

  /** Desfaz a despesa. Os serviços voltam a esperar pagamento. */
  @Post('commission-payments/:commissionPaymentId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: CommissionPaymentResponse })
  @ApiConflictResponse({ description: 'A despesa a pagar já tem pagamento' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
    @Param('commissionPaymentId', ParseUUIDPipe) id: string,
  ): Promise<CommissionPaymentResponse> {
    return this.commissions.cancel({ tenantId, companyId, userId }, collaboratorId, id);
  }
}
