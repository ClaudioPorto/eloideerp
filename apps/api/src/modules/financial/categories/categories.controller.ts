import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { Access } from '../../../shared/http/access.ts';
import { ZodBodyPipe } from '../../../shared/http/zod-body.pipe.ts';
import type { Identity } from '../../identity/index.ts';
import { CurrentIdentity, CurrentScope, type MembershipSummary } from '../../platform/index.ts';
import {
  nameSchema,
  NEW_ID,
  newIdSchema,
  type RegistryChange,
  RegistryChangeRequest,
  registryChangeSchema,
} from '../registry.ts';
import { CategoriesService, type CategoryCreation } from './categories.service.ts';

const newCategorySchema: z.ZodType<CategoryCreation> = z.object(
  {
    id: newIdSchema,
    name: nameSchema,
    kind: z.enum(FinancialCategoryKind, 'Tipo de categoria inválido.'),
  },
  'Dados inválidos.',
);

export class NewCategoryRequest {
  @ApiProperty(NEW_ID)
  id?: string;

  @ApiProperty({ maxLength: 60 })
  name!: string;

  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;
}

export class CategoryResponse extends NewCategoryRequest {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty()
  archived!: boolean;
}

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
  @ApiConflictResponse({ description: 'Já existe uma categoria ativa com este nome' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newCategorySchema)) data: CategoryCreation,
  ): Promise<CategoryResponse> {
    return this.categories.create({ tenantId, companyId, userId }, data);
  }

  /** Muda o nome, arquiva ou reativa. O tipo não muda. */
  @Patch(':categoryId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: RegistryChangeRequest })
  @ApiOkResponse({ type: CategoryResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe uma categoria ativa com este nome' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(new ZodBodyPipe(registryChangeSchema)) data: RegistryChange,
  ): Promise<CategoryResponse> {
    return this.categories.change({ tenantId, companyId, userId }, categoryId, data);
  }
}
