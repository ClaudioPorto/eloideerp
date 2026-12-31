import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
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
  OwnerPayRequest,
  OwnerPayResponse,
  ownerPaySchema,
  ReserveUseRequest,
  reserveUseSchema,
} from './owner-pay.dto.ts';
import { type OwnerPayData, OwnerPayService, type ReserveUse } from './owner-pay.service.ts';

@ApiTags('colaboradores')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@Controller('companies/:companyId/owner-pay')
export class OwnerPayController {
  constructor(@Inject(OwnerPayService) private readonly pay: OwnerPayService) {}

  /** O dono do MEI, o salário, o dia do pagamento e o que está reservado para os encargos. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: OwnerPayResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<OwnerPayResponse> {
    return this.pay.get(tenantId, companyId);
  }

  /** Cadastra o dono como colaborador e agenda o salário de todo mês. */
  @Put()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: OwnerPayRequest })
  @ApiOkResponse({ type: OwnerPayResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Não é MEI, ou outro cadastro ativo já usa o nome ou o CPF' })
  set(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(ownerPaySchema)) data: OwnerPayData,
  ): Promise<OwnerPayResponse> {
    return this.pay.set({ tenantId, companyId, userId }, data);
  }

  /** Paga um encargo com a reserva ou devolve o valor ao dinheiro disponível. */
  @Post('reserve-uses')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReserveUseRequest })
  @ApiOkResponse({ type: OwnerPayResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'O valor é maior que o reservado' })
  use(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(reserveUseSchema)) data: ReserveUse,
  ): Promise<OwnerPayResponse> {
    return this.pay.use({ tenantId, companyId, userId }, data);
  }
}
