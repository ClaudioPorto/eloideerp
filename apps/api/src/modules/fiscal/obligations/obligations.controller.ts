import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { MeiObligation } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { yearQuerySchema } from '../year.ts';
import {
  MarkRequest,
  markSchema,
  ObligationResponse,
  obligationSchema,
  periodSchema,
} from './obligation.dto.ts';
import { ObligationsService } from './obligations.service.ts';

@ApiTags('fiscal')
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou a obrigação não existe neste tenant' })
@Controller('companies/:companyId/mei-obligations')
export class ObligationsController {
  constructor(@Inject(ObligationsService) private readonly obligations: ObligationsService) {}

  /** Obrigações do MEI que vencem no ano. */
  @Get()
  @Access({ permission: 'fiscal.read', capability: 'FISCAL' })
  @ApiQuery({ name: 'year', example: '2026' })
  @ApiOkResponse({ type: [ObligationResponse] })
  dueIn(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('year', new ZodBodyPipe(yearQuerySchema)) year: number,
  ): Promise<ObligationResponse[]> {
    return this.obligations.dueIn(scope.tenantId, companyId, year);
  }

  /** Registra que o usuário já pagou ou entregou, ou desfaz. Não paga nem transmite nada. */
  @Put(':obligation/:period')
  @HttpCode(204)
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiParam({ name: 'obligation', enum: MeiObligation })
  @ApiParam({ name: 'period', example: '2026-12-01' })
  @ApiBody({ type: MarkRequest })
  @ApiNoContentResponse()
  mark(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('obligation', new ZodBodyPipe(obligationSchema)) obligation: MeiObligation,
    @Param('period', new ZodBodyPipe(periodSchema)) period: string,
    @Body(new ZodBodyPipe(markSchema)) { doneOn }: { doneOn: string | null },
  ): Promise<void> {
    return this.obligations.mark({ tenantId, companyId, userId }, obligation, period, doneOn);
  }
}
