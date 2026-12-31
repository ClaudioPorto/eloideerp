import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { TeamCostsResponse } from './team-cost.dto.ts';
import { TeamCostsService } from './team-costs.service.ts';

@ApiTags('colaboradores')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
@Controller('companies/:companyId/team-costs')
export class TeamCostsController {
  constructor(@Inject(TeamCostsService) private readonly costs: TeamCostsService) {}

  /** Estimativa de quanto cada colaborador custa por mês, com os encargos. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: TeamCostsResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<TeamCostsResponse> {
    return this.costs.get(tenantId, companyId);
  }
}
