import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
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
  ProductChangeRequest,
  productChangeSchema,
  ProductResponse,
  NewProductRequest,
  newProductSchema,
  NewProductionRequest,
  newProductionSchema,
  NewStockMovementRequest,
  newStockMovementSchema,
  RecipeRequest,
  recipeSchema,
  StockMovementResponse,
  SupplierTermsRequest,
  supplierTermsSchema,
} from './product.dto.ts';
import { ProductSuppliersService, type SupplierTerms } from './product-suppliers.service.ts';
import { type ProductChange, type ProductCreation, ProductsService } from './products.service.ts';
import { type Recipe, RecipesService } from './recipes.service.ts';
import { type NewProduction, type NewStockMovement, StockService } from './stock.service.ts';

/** Usa o recurso e as permissões do Financeiro, como os orçamentos. */
@ApiTags('vendas')
@ApiUnauthorizedResponse({ description: 'Sem sessão válida' })
@ApiForbiddenResponse({
  description: 'Sem vínculo, permissão, recurso ligado ou direito contratual',
})
@ApiNotFoundResponse({ description: 'A empresa ou o cadastro não existe neste tenant' })
@Controller('companies/:companyId/products')
export class ProductsController {
  constructor(
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(ProductSuppliersService) private readonly suppliers: ProductSuppliersService,
    @Inject(RecipesService) private readonly recipes: RecipesService,
    @Inject(StockService) private readonly stock: StockService,
  ) {}

  /** Produtos e serviços, em ordem alfabética, com os arquivados. */
  @Get()
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [ProductResponse] })
  list(
    @CurrentScope() scope: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ProductResponse[]> {
    return this.products.list(scope.tenantId, companyId);
  }

  @Post()
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewProductRequest })
  @ApiCreatedResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome' })
  create(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new ZodBodyPipe(newProductSchema)) data: ProductCreation,
  ): Promise<ProductResponse> {
    return this.products.create({ tenantId, companyId, userId }, data);
  }

  /** Muda os dados, arquiva ou reativa. */
  @Patch(':productId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: ProductChangeRequest })
  @ApiOkResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Já existe um ativo com este nome' })
  change(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodBodyPipe(productChangeSchema)) data: ProductChange,
  ): Promise<ProductResponse> {
    return this.products.change({ tenantId, companyId, userId }, productId, data);
  }

  @Get(':productId')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ProductResponse })
  get(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<ProductResponse> {
    return this.products.get(tenantId, companyId, productId);
  }

  /** Grava a ficha técnica inteira, com os itens. */
  @Put(':productId/recipe')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: RecipeRequest })
  @ApiOkResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos, ou o produto entraria nele mesmo' })
  @ApiConflictResponse({ description: 'Serviço, ou ingrediente arquivado' })
  saveRecipe(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodBodyPipe(recipeSchema)) recipe: Recipe,
  ): Promise<ProductResponse> {
    return this.recipes.save({ tenantId, companyId, userId }, productId, recipe);
  }

  @Delete(':productId/recipe')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ProductResponse })
  removeRecipe(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<ProductResponse> {
    return this.recipes.remove({ tenantId, companyId, userId }, productId);
  }

  /** Grava como o fornecedor vende o produto. O primeiro da lista vira o principal. */
  @Put(':productId/suppliers/:contactId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: SupplierTermsRequest })
  @ApiOkResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Serviço, ou fornecedor arquivado' })
  saveSupplier(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body(new ZodBodyPipe(supplierTermsSchema)) terms: SupplierTerms,
  ): Promise<ProductResponse> {
    return this.suppliers.save(
      { tenantId, companyId, userId },
      productId,
      contactId.toLowerCase(),
      terms,
    );
  }

  /** Tira o fornecedor do produto. Se era o principal, o próximo da lista fica no lugar. */
  @Delete(':productId/suppliers/:contactId')
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ProductResponse })
  removeSupplier(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ): Promise<ProductResponse> {
    return this.suppliers.remove(
      { tenantId, companyId, userId },
      productId,
      contactId.toLowerCase(),
    );
  }

  /** O que entrou e saiu, do mais novo para o mais antigo. */
  @Get(':productId/stock-movements')
  @Access({ permission: 'financial.read', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: [StockMovementResponse] })
  movements(
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<StockMovementResponse[]> {
    return this.stock.list(tenantId, companyId, productId);
  }

  /** Entrada, perda ou contagem. Devolve o produto, com o saldo novo. */
  @Post(':productId/stock-movements')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewStockMovementRequest })
  @ApiOkResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Serviço, ou `id` já usado com outros dados' })
  moveStock(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodBodyPipe(newStockMovementSchema)) movement: NewStockMovement,
  ): Promise<ProductResponse> {
    return this.stock.move({ tenantId, companyId, userId }, productId, movement);
  }

  /** Gasta o que a receita pede e soma o produto pronto. Devolve o produto, com o saldo novo. */
  @Post(':productId/productions')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiBody({ type: NewProductionRequest })
  @ApiOkResponse({ type: ProductResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos' })
  @ApiConflictResponse({ description: 'Sem ficha técnica, ou `id` já usado com outros dados' })
  produce(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodBodyPipe(newProductionSchema)) production: NewProduction,
  ): Promise<ProductResponse> {
    return this.stock.produce({ tenantId, companyId, userId }, productId, production);
  }

  /** Desfaz a produção: devolve o que ela gastou e tira o que ela somou. */
  @Post(':productId/productions/:productionId/reversal')
  @HttpCode(200)
  @Access({ permission: 'financial.manage', capability: 'FINANCIAL' })
  @ApiOkResponse({ type: ProductResponse })
  undoProduction(
    @CurrentIdentity() { userId }: Identity,
    @CurrentScope() { tenantId }: MembershipSummary,
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('productionId', ParseUUIDPipe) productionId: string,
  ): Promise<ProductResponse> {
    return this.stock.undoProduction({ tenantId, companyId, userId }, productId, productionId);
  }
}
