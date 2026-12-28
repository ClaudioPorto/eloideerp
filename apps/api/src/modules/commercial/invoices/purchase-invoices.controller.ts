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
  NewPurchaseInvoiceRequest,
  newPurchaseInvoiceSchema,
  PurchaseInvoiceResponse,
} from './purchase-invoice.dto.ts';
import { type NewPurchaseInvoice, PurchaseInvoicesService } from './purchase-invoices.service.ts';

/** Recebe os dados já conferidos, e não o arquivo: quem lê a nota é o aparelho da pessoa. */
@ApiTags('compras')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o que a nota cita não existe neste tenant' })
@Controller('companies/:companyId/purchase-invoices')
export class PurchaseInvoicesController {
  constructor(
    @Inject(PurchaseInvoicesService) private readonly invoices: PurchaseInvoicesService,
  ) {}

  /** Notas importadas, da mais nova para a mais antiga, com as desfeitas. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [PurchaseInvoiceResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<PurchaseInvoiceResponse[]> {
    return this.invoices.list(tenantId, companyId);
  }

  @Get(':invoiceId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: PurchaseInvoiceResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('invoiceId', ParseUUIDPipe) id: string,
  ): Promise<PurchaseInvoiceResponse> {
    return this.invoices.get(tenantId, companyId, id);
  }

  /** Cadastra o fornecedor e os itens que faltam, soma no estoque e registra a despesa. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewPurchaseInvoiceRequest })
  @ApiCreatedResponse({ type: PurchaseInvoiceResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Nota já importada, cadastro arquivado ou nome repetido' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newPurchaseInvoiceSchema)) data: NewPurchaseInvoice,
  ): Promise<PurchaseInvoiceResponse> {
    return this.invoices.create({ tenantId, companyId, userId }, data);
  }

  /** Desfaz a importação: estoque, despesa e pedido. Os cadastros continuam. */
  @Post(':invoiceId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: PurchaseInvoiceResponse })
  @ApiConflictResponse({ description: 'Há parcela paga' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('invoiceId', ParseUUIDPipe) id: string,
  ): Promise<PurchaseInvoiceResponse> {
    return this.invoices.cancel({ tenantId, companyId, userId }, id);
  }
}
