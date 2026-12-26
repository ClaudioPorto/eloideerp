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
import { type NewSale, newSaleSchema, SaleRequest } from '../../financial/index.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  NewQuoteRequest,
  newQuoteSchema,
  QuoteChangeRequest,
  quoteChangeSchema,
  QuoteResponse,
  statusSchema,
} from './quote.dto.ts';
import {
  type NewQuote,
  type QuoteChange,
  type QuoteStatus,
  QuotesService,
} from './quotes.service.ts';

/** Usa o recurso e as permissões do Financeiro: aprovar um orçamento registra uma venda nele. */
@ApiTags('vendas')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa, o cliente ou o orçamento não existe neste tenant' })
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/quotes')
export class QuotesController {
  constructor(@Inject(QuotesService) private readonly quotes: QuotesService) {}

  /** Orçamentos de uma situação, do mais novo para o mais antigo. Sem `status`, os abertos. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'status', enum: ['OPEN', 'APPROVED', 'DECLINED'], required: false })
  @ApiOkResponse({ type: [QuoteResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('status', new ZodBodyPipe(statusSchema.default('OPEN'))) status: QuoteStatus,
  ): Promise<QuoteResponse[]> {
    return this.quotes.list(tenantId, companyId, status);
  }

  @Get(':quoteId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: QuoteResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('quoteId', ParseUUIDPipe) id: string,
  ): Promise<QuoteResponse> {
    return this.quotes.get(tenantId, companyId, id);
  }

  /** Cria o orçamento com o próximo número da empresa. Não muda nada no Financeiro. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewQuoteRequest })
  @ApiCreatedResponse({ type: QuoteResponse })
  @ApiConflictResponse({ description: 'Cliente arquivado ou `id` já usado com outros dados' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newQuoteSchema)) data: NewQuote,
  ): Promise<QuoteResponse> {
    return this.quotes.create({ tenantId, companyId, userId }, data);
  }

  /** Substitui o orçamento inteiro, com os itens. */
  @Put(':quoteId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: QuoteChangeRequest })
  @ApiOkResponse({ type: QuoteResponse })
  @ApiConflictResponse({ description: 'Já aprovado ou recusado, ou cliente arquivado' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('quoteId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(quoteChangeSchema)) data: QuoteChange,
  ): Promise<QuoteResponse> {
    return this.quotes.change({ tenantId, companyId, userId }, id, data);
  }

  /** O cliente aprovou: registra a venda no Financeiro, já recebida ou a receber. */
  @Post(':quoteId/approval')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: SaleRequest })
  @ApiOkResponse({ type: QuoteResponse })
  @ApiConflictResponse({
    description: 'Já aprovado ou recusado, ou conta, categoria ou cliente arquivado',
  })
  approve(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('quoteId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(newSaleSchema)) sale: NewSale,
  ): Promise<QuoteResponse> {
    return this.quotes.approve({ tenantId, companyId, userId }, id, sale);
  }

  /** O cliente não quis. */
  @Post(':quoteId/refusal')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: QuoteResponse })
  @ApiConflictResponse({ description: 'Já aprovado' })
  decline(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('quoteId', ParseUUIDPipe) id: string,
  ): Promise<QuoteResponse> {
    return this.quotes.decline({ tenantId, companyId, userId }, id);
  }

  /** Desfaz a recusa. */
  @Post(':quoteId/reopening')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: QuoteResponse })
  @ApiConflictResponse({ description: 'Já aprovado' })
  reopen(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('quoteId', ParseUUIDPipe) id: string,
  ): Promise<QuoteResponse> {
    return this.quotes.reopen({ tenantId, companyId, userId }, id);
  }
}
