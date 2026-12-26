import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import { CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import { FoundResponse, searchTextSchema } from './search.dto.ts';
import { SearchService } from './search.service.ts';

@ApiTags('financeiro')
@Controller('companies/:companyId/financial-search')
export class SearchController {
  constructor(@Inject(SearchService) private readonly searches: SearchService) {}

  /** Entradas, saídas e valores a pagar e a receber, do mais novo para o mais antigo, até 50. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiQuery({ name: 'text', example: 'encomenda ana' })
  @ApiOkResponse({ type: [FoundResponse] })
  @ApiBadRequestResponse({ description: 'Texto curto ou longo demais' })
  @ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
  @ApiForbiddenResponse({
    description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
  })
  @ApiNotFoundResponse({ description: 'A empresa não existe neste tenant' })
  search(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('text', new ZodBodyPipe(searchTextSchema)) text: string,
  ): Promise<FoundResponse[]> {
    return this.searches.search(tenantId, companyId, text);
  }
}
