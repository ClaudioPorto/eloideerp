import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { FeatureCode } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { ActivitiesService } from './activities.service.ts';
import {
  activitiesSchema,
  ActivitiesRequest,
  ActivitiesResponse,
  CnaeOptionResponse,
  FeatureRequest,
  featureSchema,
} from './activity.dto.ts';

const MAX_TEXT = 100;

@ApiTags('empresa')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@Controller()
export class ActivitiesController {
  constructor(@Inject(ActivitiesService) private readonly activities: ActivitiesService) {}

  /**
   * Atividades do catálogo por código, nome oficial ou popular. Exige só a sessão porque o cadastro
   * inicial procura antes de a empresa existir.
   */
  @Get('cnaes')
  @Access('user')
  @ApiOkResponse({ type: [CnaeOptionResponse] })
  search(
    @CurrentIdentity() { userId }: Identity,
    @Query('text') text: unknown,
  ): Promise<CnaeOptionResponse[]> {
    const query = typeof text === 'string' ? text.trim().slice(0, MAX_TEXT) : '';
    return query.length < 2 ? Promise.resolve([]) : this.activities.search(userId, query);
  }

  /** Troca as atividades da empresa. Muda o que aparece para ela; nada é apagado. Só para o dono. */
  @Put('companies/:companyId/activities')
  @Access({ permission: 'company.profile.change', capability: 'COMPANY' })
  @ApiBody({ type: ActivitiesRequest })
  @ApiOkResponse({ type: ActivitiesResponse })
  @ApiBadRequestResponse({ description: 'Atividade inexistente ou repetida' })
  @ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(activitiesSchema)) { codes }: { codes: string[] },
  ): Promise<ActivitiesResponse> {
    return this.activities.change({ tenantId, companyId, userId }, codes);
  }

  /** Troca as atividades pelas que a Receita Federal tem para o CNPJ. Só para o dono. */
  @Post('companies/:companyId/activities/lookup')
  @HttpCode(200)
  @Access({ permission: 'company.profile.change', capability: 'COMPANY' })
  @ApiOkResponse({ type: ActivitiesResponse })
  @ApiNotFoundResponse({ description: 'Empresa inexistente neste tenant ou CNPJ não encontrado' })
  @ApiServiceUnavailableResponse({ description: 'A consulta externa não respondeu' })
  lookUp(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ActivitiesResponse> {
    return this.activities.lookUp({ tenantId, companyId, userId });
  }

  /** Liga ou desliga uma parte do sistema, mesmo que o ramo sugira o contrário. Só para o dono. */
  @Put('companies/:companyId/features/:feature')
  @Access({ permission: 'company.profile.change', capability: 'COMPANY' })
  @ApiParam({ name: 'feature', enum: FeatureCode })
  @ApiBody({ type: FeatureRequest })
  @ApiOkResponse({ type: ActivitiesResponse })
  @ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
  setFeature(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('feature', new ParseEnumPipe(FeatureCode)) feature: FeatureCode,
    @Body(new ZodBodyPipe(featureSchema)) { enabled }: { enabled: boolean },
  ): Promise<ActivitiesResponse> {
    return this.activities.setFeature({ tenantId, companyId, userId }, feature, enabled);
  }
}
