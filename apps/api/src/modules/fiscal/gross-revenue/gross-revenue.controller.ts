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
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { yearQuerySchema } from '../year.ts';
import {
  ClassificationRequest,
  classificationSchema,
  GrossRevenueResponse,
} from './gross-revenue.dto.ts';
import { type Classification, GrossRevenueService } from './gross-revenue.service.ts';

@ApiTags('fiscal')
@ApiBadRequestResponse({ description: 'Dados inválidos' })
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou a categoria não existe neste tenant' })
@Controller('companies/:companyId/gross-revenue')
export class GrossRevenueController {
  constructor(@Inject(GrossRevenueService) private readonly revenue: GrossRevenueService) {}

  /** Receita bruta do ano, por mês e atividade. Apoio à conferência; não é declaração. */
  @Get()
  @Access({ permission: 'fiscal.read', capability: 'FISCAL' })
  @ApiQuery({ name: 'year', example: '2026' })
  @ApiOkResponse({ type: GrossRevenueResponse })
  year(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('year', new ZodBodyPipe(yearQuerySchema)) year: number,
  ): Promise<GrossRevenueResponse> {
    return this.revenue.year(scope.tenantId, companyId, year);
  }

  /** Define como a categoria de receita conta, do ano informado em diante. */
  @Put('categories/:categoryId')
  @HttpCode(204)
  @Access({ permission: 'fiscal.manage', capability: 'FISCAL' })
  @ApiBody({ type: ClassificationRequest })
  @ApiNoContentResponse()
  classify(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(new ZodBodyPipe(classificationSchema)) data: Classification,
  ): Promise<void> {
    return this.revenue.classify({ tenantId, companyId, userId }, categoryId, data);
  }
}
