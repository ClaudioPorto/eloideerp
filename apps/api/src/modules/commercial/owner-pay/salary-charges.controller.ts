import { BadRequestException, Controller, Get, Inject, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { Access } from '../../../shared/http/access.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity } from '../../platform/index.ts';
import { SalaryChargesResponse } from './owner-pay.dto.ts';
import { chargesToView, salaryChargesOf } from './owner-pay.ts';

const salarySchema = positiveOrZeroMoneySchema('Informe o salário em reais, como 3000.00.');

@ApiTags('empresa')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@Controller('salary-charges')
export class SalaryChargesController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * Quanto um MEI separa por mês, além do salário. Exige só a sessão porque o cadastro inicial mostra
   * os encargos antes de a empresa existir. Nada é gravado.
   */
  @Get()
  @Access('user')
  @ApiQuery({ name: 'salary', example: '3000.00' })
  @ApiOkResponse({ type: SalaryChargesResponse })
  @ApiBadRequestResponse({ description: 'Salário inválido' })
  get(
    @CurrentIdentity() { userId }: Identity,
    @Query('salary') typed: unknown,
  ): Promise<SalaryChargesResponse> {
    const salary = salarySchema.safeParse(typed);
    if (!salary.success) throw new BadRequestException('Informe o salário em reais.');
    return this.database.withUser(userId, async (tx) =>
      chargesToView(await salaryChargesOf(tx, salary.data, { isMei: true })),
    );
  }
}
