import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  monthSchema,
  ReasonRequest,
  reasonSchema,
  ClassificationRequest,
  classificationSchema,
} from '../entries/entry.dto.ts';
import type { Classification } from './title-edits.service.ts';
import {
  AmountChangeRequest,
  amountChangeSchema,
  NewInstallmentsRequest,
  newInstallmentsSchema,
  NewSettlementRequest,
  newSettlementSchema,
  NewTitleRequest,
  newTitleSchema,
  TitleResponse,
  TitlesResponse,
} from './title.dto.ts';
import {
  type AmountChange,
  type NewInstallments,
  type NewSettlement,
  type NewTitle,
  TitlesService,
} from './titles.service.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({
  description: 'A empresa, a conta, a categoria ou o título não existe neste tenant',
})
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/financial-titles')
export class TitlesController {
  constructor(@Inject(TitlesService) private readonly titles: TitlesService) {}

  /**
   * Títulos em aberto ou, com `month`, todos os que vencem no mês. O mais antigo vem primeiro. Com
   * `contactId`, só os desse cliente ou fornecedor.
   */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12', required: false })
  @ApiQuery({ name: 'contactId', format: 'uuid', required: false })
  @ApiOkResponse({ type: TitlesResponse })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema.optional())) month: string | undefined,
    @Query('contactId', new ParseUUIDPipe({ optional: true })) contactId: string | undefined,
  ): Promise<TitlesResponse> {
    return this.titles.list(scope.tenantId, companyId, { month, contactId });
  }

  /** Registra um valor a receber ou a pagar. Não movimenta conta nenhuma. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewTitleRequest })
  @ApiCreatedResponse({ type: TitleResponse })
  @ApiConflictResponse({ description: 'Categoria arquivada ou `id` já usado com outros dados' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newTitleSchema)) data: NewTitle,
  ): Promise<TitleResponse> {
    return this.titles.create({ tenantId, companyId, userId }, data);
  }

  /** Divide uma venda ou compra em parcelas mensais. Cada parcela é um título. */
  @Post('installments')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewInstallmentsRequest })
  @ApiCreatedResponse({ type: [TitleResponse] })
  @ApiConflictResponse({ description: 'Categoria arquivada ou `id` já usado com outros dados' })
  createInstallments(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newInstallmentsSchema)) data: NewInstallments,
  ): Promise<TitleResponse[]> {
    return this.titles.createInstallments({ tenantId, companyId, userId }, data);
  }

  /** Cancela de uma vez todas as parcelas. Só é possível sem baixas ativas em nenhuma delas. */
  @Post('installments/:planId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReasonRequest })
  @ApiOkResponse({ type: [TitleResponse] })
  @ApiConflictResponse({ description: 'Há parcela com baixa que não foi estornada' })
  cancelInstallments(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body(new ZodBodyPipe(reasonSchema)) data: { reason: string },
  ): Promise<TitleResponse[]> {
    return this.titles.cancelInstallments({ tenantId, companyId, userId }, planId, data.reason);
  }

  /** Baixa total ou parcial: cria o lançamento. Para desfazer, estorne esse lançamento. */
  @Post(':titleId/settlements')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewSettlementRequest })
  @ApiCreatedResponse({ type: TitleResponse })
  @ApiConflictResponse({
    description:
      'Valor maior que o em aberto, título cancelado, conta arquivada ou `id` já usado com outros dados',
  })
  settle(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('titleId', ParseUUIDPipe) titleId: string,
    @Body(new ZodBodyPipe(newSettlementSchema)) data: NewSettlement,
  ): Promise<TitleResponse> {
    return this.titles.settle({ tenantId, companyId, userId }, titleId, data);
  }

  /** Troca o valor de um título sem pagamento: cancela este e cria outro no lugar. */
  @Post(':titleId/amount-change')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: AmountChangeRequest })
  @ApiCreatedResponse({ type: TitleResponse })
  @ApiConflictResponse({ description: 'Título com pagamento, cancelado ou `id` já usado' })
  changeAmount(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('titleId', ParseUUIDPipe) titleId: string,
    @Body(new ZodBodyPipe(amountChangeSchema)) data: AmountChange,
  ): Promise<TitleResponse> {
    return this.titles.changeAmount({ tenantId, companyId, userId }, titleId, data);
  }

  /** Troca a categoria e o cliente ou fornecedor. Vale para todas as parcelas e os pagamentos. */
  @Patch(':titleId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ClassificationRequest })
  @ApiOkResponse({ type: TitleResponse })
  @ApiConflictResponse({ description: 'Título cancelado ou categoria arquivada' })
  edit(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('titleId', ParseUUIDPipe) titleId: string,
    @Body(new ZodBodyPipe(classificationSchema)) data: Classification,
  ): Promise<TitleResponse> {
    return this.titles.edit({ tenantId, companyId, userId }, titleId, data);
  }

  /** Encerra um título lançado por engano. */
  @Post(':titleId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReasonRequest })
  @ApiOkResponse({ type: TitleResponse })
  @ApiConflictResponse({ description: 'O título tem baixas que não foram estornadas' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('titleId', ParseUUIDPipe) titleId: string,
    @Body(new ZodBodyPipe(reasonSchema)) data: { reason: string },
  ): Promise<TitleResponse> {
    return this.titles.cancel({ tenantId, companyId, userId }, titleId, data.reason);
  }
}
