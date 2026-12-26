import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductKind, ProductUnit, StockMovementKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { QUANTITY_API, quantityOrZeroSchema, quantitySchema } from '../quantity.ts';
import type { ProductChange, ProductCreation } from './products.service.ts';
import type { Recipe } from './recipes.service.ts';
import type { NewProduction, NewStockMovement } from './stock.service.ts';

/** O mesmo limite da descrição de um item do orçamento, que recebe o nome. */
const MAX_NAME = 140;
const PRICE_MESSAGE = 'Informe o preço em reais, com até duas casas decimais, ou deixe em branco.';

const kind = z.enum(ProductKind, 'Escolha entre produto, serviço e ingrediente.');
const unit = z.enum(ProductUnit, 'Escolha a unidade.');
const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const price = moneySchema(PRICE_MESSAGE)
  .refine((amount) => amount.gte(0), PRICE_MESSAGE)
  .nullable();
const minStock = quantityOrZeroSchema(
  'Informe a quantidade do aviso, com até três casas decimais, ou deixe em branco.',
).nullable();

const supplierId = z.uuid('Escolha o fornecedor.').toLowerCase().nullable();

export const newProductSchema: z.ZodType<ProductCreation> = z.object(
  {
    id: z.uuid('Identificador inválido.').optional(),
    kind,
    name,
    price: price.default(null),
    unit: unit.default('UNIT'),
    minStock: minStock.default(null),
    supplierId: supplierId.default(null),
  },
  'Dados inválidos.',
);

export const productChangeSchema: z.ZodType<ProductChange> = z
  .object(
    {
      kind: kind.optional(),
      name: name.optional(),
      price: price.optional(),
      unit: unit.optional(),
      minStock: minStock.optional(),
      supplierId: supplierId.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

const MAX_ITEMS = 50;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} ingredientes.`;
const QUANTITY_MESSAGE = 'Informe a quantidade, maior que zero e com até três casas decimais.';
const MAX_NOTE = 140;

export const recipeSchema: z.ZodType<Recipe> = z.object(
  {
    yield: quantitySchema(
      'Informe quanto a receita faz, maior que zero e com até três casas decimais.',
    ),
    items: z
      .array(
        z.object(
          {
            productId: z.uuid('Escolha o ingrediente.'),
            quantity: quantitySchema(QUANTITY_MESSAGE),
          },
          'Informe o ingrediente e a quantidade.',
        ),
        ITEMS_MESSAGE,
      )
      .min(1, ITEMS_MESSAGE)
      .max(MAX_ITEMS, ITEMS_MESSAGE)
      .refine(
        (items) => new Set(items.map((item) => item.productId.toLowerCase())).size === items.length,
        'Cada ingrediente entra uma vez só. Some as quantidades.',
      ),
  },
  'Dados inválidos.',
);

export const newStockMovementSchema: z.ZodType<NewStockMovement> = z
  .object(
    {
      id: z.uuid('Identificador inválido.'),
      kind: z.enum(['ENTRY', 'LOSS', 'COUNT'], 'Escolha entre entrada, perda e contagem.'),
      quantity: quantityOrZeroSchema('Informe a quantidade, com até três casas decimais.'),
      note: lineSchema(MAX_NOTE, `A observação pode ter até ${MAX_NOTE} caracteres.`)
        .nullable()
        .default(null),
    },
    'Dados inválidos.',
  )
  .refine(({ kind, quantity }) => kind === 'COUNT' || quantity.gt(0), {
    message: QUANTITY_MESSAGE,
    when: ({ issues }) => issues.length === 0,
  });

export const newProductionSchema: z.ZodType<NewProduction> = z.object(
  { id: z.uuid('Identificador inválido.'), quantity: quantitySchema(QUANTITY_MESSAGE) },
  'Dados inválidos.',
);

const UNIT = { enum: ProductUnit, enumName: 'ProductUnit' };
const MIN_STOCK = {
  type: String,
  nullable: true,
  example: '2',
  description: 'Avisa quando o estoque chega a esta quantidade',
};
const SUPPLIER = {
  type: String,
  format: 'uuid',
  nullable: true,
  required: false,
  description: 'Fornecedor principal',
};
const KIND = { enum: ProductKind, enumName: 'ProductKind' };
const PRICE = {
  type: String,
  nullable: true,
  example: '45.90',
  description: 'Texto, com ponto e até duas casas decimais. Nulo se muda a cada venda',
};

export class NewProductRequest {
  @ApiProperty({
    format: 'uuid',
    required: false,
    description: 'Gerado por quem envia: repetir o pedido com o mesmo `id` não duplica',
  })
  id?: string;

  @ApiProperty(KIND)
  kind!: ProductKind;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;

  @ApiProperty({ ...UNIT, required: false, default: 'UNIT' })
  unit?: ProductUnit;

  @ApiProperty({ ...MIN_STOCK, required: false })
  minStock?: string | null;

  @ApiProperty(SUPPLIER)
  supplierId?: string | null;
}

/** Só muda o que vier. Preço nulo apaga o que havia. */
export class ProductChangeRequest {
  @ApiProperty({ ...KIND, required: false })
  kind?: ProductKind;

  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;

  @ApiProperty({ ...UNIT, required: false, description: 'Não muda depois de usada' })
  unit?: ProductUnit;

  @ApiProperty({ ...MIN_STOCK, required: false })
  minStock?: string | null;

  @ApiProperty(SUPPLIER)
  supplierId?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

class RecipeItemData {
  @ApiProperty({ format: 'uuid', description: 'Produto ou ingrediente que entra na receita' })
  productId!: string;

  @ApiProperty({ ...QUANTITY_API, description: 'Na unidade do produto que entra' })
  quantity!: string;
}

export class RecipeRequest {
  @ApiProperty({ ...QUANTITY_API, description: 'Quanto a receita faz, na unidade do produto' })
  yield!: string;

  @ApiProperty({ type: [RecipeItemData], minItems: 1, maxItems: MAX_ITEMS })
  items!: RecipeItemData[];
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não conta duas vezes. */
export class NewStockMovementRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['ENTRY', 'LOSS', 'COUNT'] })
  kind!: string;

  @ApiProperty({ ...QUANTITY_API, description: 'Quanto entrou, saiu ou foi contado' })
  quantity!: string;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTE })
  note?: string | null;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não produz duas vezes. */
export class NewProductionRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ ...QUANTITY_API, description: 'Quanto foi feito, na unidade do produto' })
  quantity!: string;
}

class MovementProduction {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'O que foi produzido' })
  productId!: string;

  @ApiProperty()
  productName!: string;

  @ApiProperty({ ...QUANTITY_API, description: 'Quanto foi produzido' })
  quantity!: string;

  @ApiProperty({ description: 'Se a produção foi desfeita' })
  reversed!: boolean;
}

class MovementOrigin {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  number!: number;
}

export class StockMovementResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: StockMovementKind, enumName: 'StockMovementKind' })
  kind!: StockMovementKind;

  @ApiProperty({ example: '-0.25', description: 'Quanto o saldo mudou' })
  quantity!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Só nas contagens' })
  counted!: string | null;

  @ApiProperty({ type: String, nullable: true })
  note!: string | null;

  @ApiProperty({ type: MovementProduction, nullable: true })
  production!: MovementProduction | null;

  @ApiProperty({ type: MovementOrigin, nullable: true, description: 'O orçamento que virou venda' })
  quote!: MovementOrigin | null;

  @ApiProperty({
    type: MovementOrigin,
    nullable: true,
    description: 'O pedido de compra que chegou',
  })
  purchaseOrder!: MovementOrigin | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

class ProductSupplier {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class ProductResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(KIND)
  kind!: ProductKind;

  @ApiProperty()
  name!: string;

  @ApiProperty(PRICE)
  price!: string | null;

  @ApiProperty(UNIT)
  unit!: ProductUnit;

  @ApiProperty({ type: RecipeRequest, nullable: true, description: 'Ficha técnica' })
  recipe!: RecipeRequest | null;

  @ApiProperty(MIN_STOCK)
  minStock!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2.5',
    description: 'Saldo, na unidade do produto. Nulo se nunca teve movimento',
  })
  stock!: string | null;

  @ApiProperty({ ...QUANTITY_API, description: 'Pedido a fornecedores e que ainda não chegou' })
  onOrder!: string;

  @ApiProperty({ type: ProductSupplier, nullable: true, description: 'Fornecedor principal' })
  supplier!: ProductSupplier | null;

  @ApiProperty()
  archived!: boolean;
}
