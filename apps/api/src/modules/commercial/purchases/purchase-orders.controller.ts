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
  NewPurchaseOrderRequest,
  newPurchaseOrderSchema,
  PurchaseOrderResponse,
  ReceiptRequest,
  receiptSchema,
} from './purchase-order.dto.ts';
import {
  type NewPurchaseOrder,
  PurchaseOrdersService,
  type Receipt,
} from './purchase-orders.service.ts';

/** Usa o recurso e as permissões do Financeiro, como os orçamentos. */
@ApiTags('compras')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa, o produto ou o pedido não existe neste tenant' })
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/purchase-orders')
export class PurchaseOrdersController {
  constructor(@Inject(PurchaseOrdersService) private readonly orders: PurchaseOrdersService) {}

  /** Pedidos de compra, do mais novo para o mais antigo. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [PurchaseOrderResponse] })
  list(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<PurchaseOrderResponse[]> {
    return this.orders.list(tenantId, companyId);
  }

  @Get(':orderId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: PurchaseOrderResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('orderId', ParseUUIDPipe) id: string,
  ): Promise<PurchaseOrderResponse> {
    return this.orders.get(tenantId, companyId, id);
  }

  /** Grava o pedido. Não envia nada ao fornecedor nem mexe no estoque. */
  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewPurchaseOrderRequest })
  @ApiCreatedResponse({ type: PurchaseOrderResponse })
  @ApiConflictResponse({ description: 'Serviço, cadastro arquivado ou `id` já usado' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newPurchaseOrderSchema)) data: NewPurchaseOrder,
  ): Promise<PurchaseOrderResponse> {
    return this.orders.create({ tenantId, companyId, userId }, data);
  }

  /** A compra chegou: soma no estoque e, se vier `expense`, registra a despesa. */
  @Post(':orderId/receipt')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ReceiptRequest })
  @ApiOkResponse({ type: PurchaseOrderResponse })
  @ApiConflictResponse({ description: 'Já recebido ou cancelado, ou cadastro arquivado' })
  receive(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('orderId', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(receiptSchema)) receipt: Receipt,
  ): Promise<PurchaseOrderResponse> {
    return this.orders.receive({ tenantId, companyId, userId }, id, receipt);
  }

  @Post(':orderId/cancellation')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: PurchaseOrderResponse })
  @ApiConflictResponse({ description: 'Já recebido' })
  cancel(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('orderId', ParseUUIDPipe) id: string,
  ): Promise<PurchaseOrderResponse> {
    return this.orders.cancel({ tenantId, companyId, userId }, id);
  }
}
