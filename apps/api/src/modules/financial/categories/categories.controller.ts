import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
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
import {
  CategoriesService,
  type CategoryChange,
  type CategoryCreation,
} from './categories.service.ts';
import {
  CategoryChangeRequest,
  categoryChangeSchema,
  CategoryResponse,
  NewCategoryRequest,
  newCategorySchema,
} from './category.dto.ts';

@ApiTags('financeiro')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou a categoria não existe neste tenant' })
@Controller('companies/:companyId/financial-categories')
export class CategoriesController {
  constructor(@Inject(CategoriesService) private readonly categories: CategoriesService) {}

  /** Categorias da empresa, em ordem alfabética, com as arquivadas. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [CategoryResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<CategoryResponse[]> {
    return this.categories.list(scope.tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewCategoryRequest })
  @ApiCreatedResponse({ type: CategoryResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({
    description: 'Nome repetido, ou categoria pai arquivada ou de outro tipo',
  })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newCategorySchema)) data: CategoryCreation,
  ): Promise<CategoryResponse> {
    return this.categories.create({ tenantId, companyId, userId }, data);
  }

  /** Muda o nome ou a categoria pai, arquiva ou reativa. O tipo não muda. */
  @Patch(':categoryId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: CategoryChangeRequest })
  @ApiOkResponse({ type: CategoryResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({
    description:
      'Nome repetido, categoria pai arquivada, de outro tipo ou dentro desta, ou arquivamento com subcategorias ativas',
  })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(new ZodBodyPipe(categoryChangeSchema)) data: CategoryChange,
  ): Promise<CategoryResponse> {
    return this.categories.change({ tenantId, companyId, userId }, categoryId, data);
  }
}
