import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { RatePlanData } from '../../financial/index.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { HourlyRateResponse, RatePlanRequest, ratePlanSchema } from './hourly-rate.dto.ts';
import { HourlyRateService } from './hourly-rate.service.ts';

@ApiTags('colaboradores')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o colaborador não existe neste tenant' })
@Controller('companies/:companyId/collaborators/:collaboratorId/hourly-rate')
export class HourlyRateController {
  constructor(@Inject(HourlyRateService) private readonly rates: HourlyRateService) {}

  /** Quanto o terceiro precisa cobrar por hora, com os encargos dele. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: HourlyRateResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
  ): Promise<HourlyRateResponse> {
    return this.rates.get({ tenantId, companyId }, collaboratorId);
  }

  /** Guarda o ganho desejado, os dias e as horas, e devolve a conta. */
  @Put()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: RatePlanRequest })
  @ApiOkResponse({ type: HourlyRateResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'A pessoa não é terceira' })
  save(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('collaboratorId', ParseUUIDPipe) collaboratorId: string,
    @Body(new ZodBodyPipe(ratePlanSchema)) data: RatePlanData,
  ): Promise<HourlyRateResponse> {
    return this.rates.save({ tenantId, companyId, userId }, collaboratorId, data);
  }
}
