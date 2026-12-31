import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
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
import { ProfitGoalRequest, ProfitGoalResponse, profitGoalSchema } from './profit-goal.dto.ts';
import { type ProfitGoalData, ProfitGoalService } from './profit-goal.service.ts';

@ApiTags('lucro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/profit-goal')
export class ProfitGoalController {
  constructor(@Inject(ProfitGoalService) private readonly goal: ProfitGoalService) {}

  /** O lucro desejado e o objetivo por km, hora e minuto, com os custos de hoje. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ProfitGoalResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ProfitGoalResponse> {
    return this.goal.get(tenantId, companyId);
  }

  @Put()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ProfitGoalRequest })
  @ApiOkResponse({ type: ProfitGoalResponse })
  set(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(profitGoalSchema)) data: ProfitGoalData,
  ): Promise<ProfitGoalResponse> {
    return this.goal.set({ tenantId, companyId, userId }, data);
  }
}
