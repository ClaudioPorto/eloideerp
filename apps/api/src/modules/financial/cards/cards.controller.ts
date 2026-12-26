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
  CardChangeRequest,
  cardChangeSchema,
  CardResponse,
  NewCardRequest,
  newCardSchema,
  InvoicePaymentEditRequest,
  invoicePaymentEditSchema,
  InvoicePaymentResponse,
  NewInvoicePaymentRequest,
  newInvoicePaymentSchema,
} from './card.dto.ts';
import { InvoicesService, type NewInvoicePayment } from './invoices.service.ts';
import { ReasonRequest, reasonSchema } from '../entries/entry.dto.ts';
import { type CardChange, CardsService, type CardCreation } from './cards.service.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa, o cartão ou o pagamento não existe neste tenant' })
@Controller('companies/:companyId/credit-cards')
export class CardsController {
  constructor(
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(InvoicesService) private readonly invoices: InvoicesService,
  ) {}

  /** Cartões de crédito, com os arquivados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [CardResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<CardResponse[]> {
    return this.cards.list(scope.tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewCardRequest })
  @ApiCreatedResponse({ type: CardResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newCardSchema)) data: CardCreation,
  ): Promise<CardResponse> {
    return this.cards.create({ tenantId, companyId, userId }, data);
  }

  /** Muda os dados, arquiva ou reativa. */
  @Patch(':cardId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: CardChangeRequest })
  @ApiOkResponse({ type: CardResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body(new ZodBodyPipe(cardChangeSchema)) data: CardChange,
  ): Promise<CardResponse> {
    return this.cards.change({ tenantId, companyId, userId }, cardId, data);
  }

  /** Paga a fatura inteira: baixa todas as compras em aberto que vencem no dia informado. */
  @Post(':cardId/invoice-payments')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewInvoicePaymentRequest })
  @ApiCreatedResponse({ type: InvoicePaymentResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Fatura paga ou com outro total, ou conta arquivada' })
  pay(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body(new ZodBodyPipe(newInvoicePaymentSchema)) data: NewInvoicePayment,
  ): Promise<InvoicePaymentResponse> {
    return this.invoices.pay({ tenantId, companyId, userId }, cardId, data);
  }

  /** Troca a conta de onde saiu o dinheiro da fatura. */
  @Patch(':cardId/invoice-payments/:paymentId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: InvoicePaymentEditRequest })
  @ApiOkResponse({ type: InvoicePaymentResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Pagamento estornado ou conta arquivada' })
  editPayment(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body(new ZodBodyPipe(invoicePaymentEditSchema)) { accountId }: { accountId: string },
  ): Promise<InvoicePaymentResponse> {
    return this.invoices.edit({ tenantId, companyId, userId }, cardId, paymentId, accountId);
  }

  /** Estorna o pagamento inteiro. A fatura volta a ficar em aberto. */
  @Post(':cardId/invoice-payments/:paymentId/reversal')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReasonRequest })
  @ApiOkResponse({ type: InvoicePaymentResponse })
  @ApiBadRequestResponse({ description: 'Motivo inválido' })
  reverse(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body(new ZodBodyPipe(reasonSchema)) { reason }: { reason: string },
  ): Promise<InvoicePaymentResponse> {
    return this.invoices.reverse({ tenantId, companyId, userId }, cardId, paymentId, reason);
  }
}
