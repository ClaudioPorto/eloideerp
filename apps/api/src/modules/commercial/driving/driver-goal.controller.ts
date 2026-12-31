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
import type { SalaryData } from '../owner-pay/owner-pay.service.ts';
import { DriverGoalService } from './driver-goal.service.ts';
import { GoalRequest, GoalResponse, goalSchema } from './driving.dto.ts';

@ApiTags('motorista')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@Controller('companies/:companyId/driver-goal')
export class DriverGoalController {
  constructor(@Inject(DriverGoalService) private readonly goal: DriverGoalService) {}

  /** Quanto precisa sobrar por dia de trabalho, com as contas fixas de hoje. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: GoalResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<GoalResponse> {
    return this.goal.get(tenantId, companyId);
  }

  @Put()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: GoalRequest })
  @ApiOkResponse({ type: GoalResponse })
  set(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(goalSchema)) data: SalaryData,
  ): Promise<GoalResponse> {
    return this.goal.set({ tenantId, companyId, userId }, data);
  }
}
