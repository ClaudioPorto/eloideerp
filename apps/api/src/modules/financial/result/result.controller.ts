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
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Period } from '../../../shared/time/civil-date.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { monthSchema, NamedReference, periodSchema } from '../entries/entry.dto.ts';
import { ResultService } from './result.service.ts';

class CategoryAmountResponse extends NamedReference {
  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Categoria pai, que também está na lista',
  })
  parentId!: string | null;

  @ApiProperty({ example: '1234.56', description: 'Só o que foi registrado nela mesma' })
  amount!: string;

  @ApiProperty({ example: '2345.67', description: 'Com tudo o que está nas subcategorias' })
  total!: string;
}

class AdjustmentResponse {
  @ApiProperty({ enum: ['LATE_FEE', 'DISCOUNT'] })
  type!: 'LATE_FEE' | 'DISCOUNT';

  @ApiProperty({
    enum: FinancialCategoryKind,
    description: 'Juros recebidos e desconto obtido são receita; o contrário, despesa',
  })
  kind!: FinancialCategoryKind;

  @ApiProperty({ example: '12.34' })
  amount!: string;
}

class ResultResponse {
  @ApiProperty({ example: '1000.00' })
  income!: string;

  @ApiProperty({ example: '400.00' })
  expense!: string;

  @ApiProperty({ example: '600.00', description: 'Receitas menos despesas; pode ser negativo' })
  result!: string;

  @ApiProperty({
    type: [CategoryAmountResponse],
    description: 'Só as categorias com valor no mês, nelas ou nas subcategorias, arquivadas ou não',
  })
  categories!: CategoryAmountResponse[];

  @ApiProperty({
    type: [AdjustmentResponse],
    description: 'Juros, multas e descontos dos pagamentos do mês, já somados nos totais',
  })
  adjustments!: AdjustmentResponse[];
}

class MonthResultResponse {
  @ApiProperty({ example: '2026-12' })
  month!: string;

  @ApiProperty({ example: '1000.00' })
  income!: string;

  @ApiProperty({ example: '400.00' })
  expense!: string;

  @ApiProperty({ example: '600.00', description: 'Receitas menos despesas; pode ser negativo' })
  result!: string;
}

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@Controller('companies/:companyId/financial-result')
export class ResultController {
  constructor(@Inject(ResultService) private readonly result: ResultService) {}

  /**
   * Resultado gerencial do mês, pela data da venda ou da compra. Juros, multas e descontos contam
   * na data do pagamento. Não é o saldo de caixa nem a
   * receita bruta para fins fiscais.
   */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'month', example: '2026-12' })
  @ApiOkResponse({ type: ResultResponse })
  @ApiBadRequestResponse({ description: 'Mês inválido' })
  month(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('month', new ZodBodyPipe(monthSchema)) month: string,
  ): Promise<ResultResponse> {
    return this.result.month(scope.tenantId, companyId, month);
  }
  /** O mesmo resultado, somado em vários meses. */
  @Get('period')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'from', example: '2026-01' })
  @ApiQuery({ name: 'to', example: '2026-12' })
  @ApiOkResponse({ type: ResultResponse })
  @ApiBadRequestResponse({ description: 'Período inválido ou com mais de 24 meses' })
  period(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query(new ZodBodyPipe(periodSchema)) period: Period,
  ): Promise<ResultResponse> {
    return this.result.period(scope.tenantId, companyId, period);
  }

  /** Totais de cada mês do período, em ordem, com os meses sem movimento. */
  @Get('months')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'from', example: '2026-01' })
  @ApiQuery({ name: 'to', example: '2026-12' })
  @ApiOkResponse({ type: [MonthResultResponse] })
  @ApiBadRequestResponse({ description: 'Período inválido ou com mais de 24 meses' })
  months(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query(new ZodBodyPipe(periodSchema)) period: Period,
  ): Promise<MonthResultResponse[]> {
    return this.result.months(scope.tenantId, companyId, period);
  }
}
