import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { monthSchema } from '../../financial/index.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { StockMonthResponse } from './product.dto.ts';
import { StockService } from './stock.service.ts';

@ApiTags('vendas')
@Controller('companies/:companyId/stock-movements')
export class StockMovementsController {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  /** O que entrou e saiu do estoque no mês, de todos os produtos. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: StockMonthResponse })
  @ApiBadRequestResponse({ description: 'Mês inválido' })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
  @ApiForbiddenResponse({
    description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
  })
  @ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
  month(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<StockMonthResponse> {
    return this.stock.month(tenantId, companyId, month);
  }
}
