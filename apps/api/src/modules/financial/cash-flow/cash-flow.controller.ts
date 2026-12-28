import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Period } from '../../../shared/time/civil-date.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { monthSchema, periodSchema } from '../entries/entry.dto.ts';
import { CashFlowService } from './cash-flow.service.ts';

class BalanceResponse {
  @ApiProperty({ example: '1000.00', description: 'Saldo no início do mês' })
  opening!: string;

  @ApiProperty({ example: '500.00', description: 'Recebido no mês' })
  income!: string;

  @ApiProperty({ example: '200.00', description: 'Pago no mês' })
  expense!: string;

  @ApiProperty({
    example: '1300.00',
    description: 'Saldo inicial mais entradas menos saídas, com as transferências de cada conta',
  })
  closing!: string;
}

class AccountBalanceResponse extends BalanceResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    format: 'date',
    description: 'Se cair no mês pedido, `opening` é o saldo inicial cadastrado nesse dia',
  })
  openingDate!: string;

  @ApiProperty({ example: '50.00', description: 'Recebido de outras contas da empresa no mês' })
  transferredIn!: string;

  @ApiProperty({ example: '50.00', description: 'Enviado a outras contas da empresa no mês' })
  transferredOut!: string;
}

class CashFlowResponse {
  @ApiProperty({ type: BalanceResponse })
  total!: BalanceResponse;

  @ApiProperty({ type: [AccountBalanceResponse] })
  accounts!: AccountBalanceResponse[];
}

class MonthCashFlowResponse extends BalanceResponse {
  @ApiProperty({ example: '2026-12' })
  month!: string;
}

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@Controller('companies/:companyId/financial-cash-flow')
export class CashFlowController {
  constructor(@Inject(CashFlowService) private readonly cashFlow: CashFlowService) {}

  /** Saldos do mês, por conta e no total, pela data de pagamento. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: CashFlowResponse })
  @ApiBadRequestResponse({ description: 'Mês inválido' })
  month(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<CashFlowResponse> {
    return this.cashFlow.month(scope.tenantId, companyId, month);
  }
  /** Saldos de todas as contas juntas, mês a mês, em ordem. */
  @Get('months')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'from', example: '2026-01' })
  @ApiQuery({ name: 'to', example: '2026-12' })
  @ApiOkResponse({ type: [MonthCashFlowResponse] })
  @ApiBadRequestResponse({ description: 'Período inválido ou com mais de 24 meses' })
  months(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query(new ZodBodyPipe(periodSchema)) period: Period,
  ): Promise<MonthCashFlowResponse[]> {
    return this.cashFlow.months(scope.tenantId, companyId, period);
  }
}
