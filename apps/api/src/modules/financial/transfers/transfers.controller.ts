import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { monthSchema, ReasonRequest, reasonSchema } from '../entries/entry.dto.ts';
import { NewTransferRequest, newTransferSchema, TransferResponse } from './transfer.dto.ts';
import { type NewTransfer, TransfersService } from './transfers.service.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, a conta ou a transferência não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/financial-transfers')
export class TransfersController {
  constructor(@Inject(TransfersService) private readonly transfers: TransfersService) {}

  /** Transferências do mês, da mais recente para a mais antiga. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: [TransferResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<TransferResponse[]> {
    return this.transfers.listMonth(scope.tenantId, companyId, month);
  }

  /** Registra dinheiro que passou de uma conta para outra. Não é receita nem despesa. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewTransferRequest })
  @ApiCreatedResponse({ type: TransferResponse })
  @ApiConflictResponse({ description: 'Conta arquivada ou `id` já usado com outros dados' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newTransferSchema)) data: NewTransfer,
  ): Promise<TransferResponse> {
    return this.transfers.create({ tenantId, companyId, userId }, data);
  }

  /** Anula a transferência inteira. Ela continua na lista, mas sai dos saldos. */
  @Post(':transferId/reversal')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReasonRequest })
  @ApiOkResponse({ type: TransferResponse })
  reverse(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body(new ZodBodyPipe(reasonSchema)) data: { reason: string },
  ): Promise<TransferResponse> {
    return this.transfers.reverse({ tenantId, companyId, userId }, transferId, data.reason);
  }
}
