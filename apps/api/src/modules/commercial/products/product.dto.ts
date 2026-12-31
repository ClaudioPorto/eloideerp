import { ApiProperty, PickType } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductKind, ProductUnit, StockMovementKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import {
  QUANTITY_API,
  quantityOrZeroSchema,
  quantitySchema,
  recipeQuantitySchema,
} from '../quantity.ts';
import { PROFIT_PERCENT_API, profitPercentSchema } from '../profit/profit-percent.ts';
import type { ProductChange, ProductCreation, PurchasedProduct } from './products.service.ts';
import type { Recipe } from './recipes.service.ts';
import type { SupplierTerms } from './product-suppliers.service.ts';
import type { NewProduction, NewStockMovement } from './stock.service.ts';
import { isMass, isWhole } from './units.ts';

/** O mesmo limite da descrição de um item do orçamento, que recebe o nome. */
const MAX_NAME = 140;
const PRICE_MESSAGE = 'Informe o preço em reais, com até duas casas decimais, ou deixe em branco.';

/** O app instalado antes da marca de venda ainda envia o ingrediente, que é um produto não vendido. */
const LEGACY_INGREDIENT = 'INGREDIENT';
const kind = z.enum(
  [...Object.values(ProductKind), LEGACY_INGREDIENT],
  'Escolha entre produto e serviço.',
);
const forSale = z.boolean('Informe se você vende este item.');
const CONTENT_UNITS = ['KILOGRAM', 'LITER', 'METER'] as const;

const unit = z.enum(ProductUnit, 'Escolha a unidade de medida.');
const content = z
  .object(
    {
      quantity: quantitySchema(
        'Informe quanto há em cada unidade, maior que zero e com até três casas decimais.',
      ),
      unit: z.enum(CONTENT_UNITS, 'Escolha a medida do conteúdo.'),
    },
    'Informe quanto há em cada unidade, ou deixe em branco.',
  )
  .nullable();
const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const price = positiveOrZeroMoneySchema(PRICE_MESSAGE).nullable();
const cost = positiveOrZeroMoneySchema(
  'Informe o custo em reais, com até duas casas decimais, ou deixe em branco.',
).nullable();
const profitPercent = profitPercentSchema.nullable();
const tracksStock = z.boolean('Informe se controla o estoque.');
const literWeight = quantitySchema(
  'Informe quantos quilos tem um litro, com até três casas decimais, ou deixe em branco.',
).nullable();
const minStock = quantityOrZeroSchema(
  'Informe a quantidade do aviso, com até três casas decimais, ou deixe em branco.',
).nullable();

const supplierId = z.uuid('Escolha o fornecedor.').toLowerCase().nullable();

export const newProductSchema: z.ZodType<ProductCreation> = z
  .object(
    {
      id: z.uuid('Identificador inválido.').optional(),
      kind,
      forSale: forSale.default(true),
      name,
      price: price.default(null),
      cost: cost.default(null),
      profitPercent: profitPercent.default(null),
      tracksStock: tracksStock.default(true),
      unit: unit.default('UNIT'),
      content: content.default(null),
      literWeight: literWeight.default(null),
      minStock: minStock.default(null),
      supplierId: supplierId.default(null),
    },
    'Dados inválidos.',
  )
  .refine(({ unit, literWeight }) => isMass(unit) || !literWeight, {
    message: 'O peso do litro só vale para o que se pesa.',
    when: ({ issues }) => issues.length === 0,
  })
  .refine(({ unit, content }) => isWhole(unit) || !content, {
    message: 'Só o que se conta inteiro tem conteúdo em cada unidade.',
    when: ({ issues }) => issues.length === 0,
  })
  .transform(({ kind, ...product }) =>
    kind === LEGACY_INGREDIENT
      ? { ...product, kind: ProductKind.PRODUCT, forSale: false }
      : { ...product, kind },
  );

export const purchasedProductSchema: z.ZodType<PurchasedProduct> = z.object(
  {
    kind: z.enum(ProductKind, 'Escolha entre produto e serviço.'),
    forSale: forSale.default(false),
    name,
    unit: unit.default('UNIT'),
  },
  'Informe o nome e o tipo do que vai ser cadastrado.',
);

export const productChangeSchema: z.ZodType<ProductChange> = z
  .object(
    {
      kind: kind.optional(),
      forSale: forSale.optional(),
      name: name.optional(),
      price: price.optional(),
      cost: cost.optional(),
      profitPercent: profitPercent.optional(),
      tracksStock: tracksStock.optional(),
      unit: unit.optional(),
      content: content.optional(),
      literWeight: literWeight.optional(),
      minStock: minStock.optional(),
      supplierId: supplierId.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  )
  .transform(({ kind, ...change }) =>
    kind === LEGACY_INGREDIENT
      ? { ...change, kind: ProductKind.PRODUCT, forSale: false }
      : { ...change, kind },
  );

const MAX_ITEMS = 50;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} insumos.`;
const QUANTITY_MESSAGE = 'Informe a quantidade, maior que zero e com até três casas decimais.';
const MAX_NOTE = 140;

const MAX_PACKAGE = 60;
const MAX_DELIVERY_DAYS = 365;
const MAX_QUALITY = 5;
const QUALITY_MESSAGE = `Informe a qualidade, de 1 a ${MAX_QUALITY}, ou deixe em branco.`;
const DAYS_MESSAGE = `Informe o prazo em dias, até ${MAX_DELIVERY_DAYS}, ou deixe em branco.`;

export const packageSchema = z
  .object(
    {
      name: lineSchema(MAX_PACKAGE, `Informe a embalagem, com até ${MAX_PACKAGE} caracteres.`),
      quantity: quantitySchema(
        'Informe quanto vem na embalagem, maior que zero e com até três casas decimais.',
      ),
    },
    'Informe a embalagem e quanto vem nela.',
  )
  .nullable();

export const packagePriceSchema = price;

export const supplierTermsSchema: z.ZodType<SupplierTerms> = z.object(
  {
    package: packageSchema.default(null),
    price: price.default(null),
    minQuantity: quantitySchema(
      'Informe a quantidade mínima, com até três casas decimais, ou deixe em branco.',
    )
      .nullable()
      .default(null),
    deliveryDays: z
      .int(DAYS_MESSAGE)
      .min(0, DAYS_MESSAGE)
      .max(MAX_DELIVERY_DAYS, DAYS_MESSAGE)
      .nullable()
      .default(null),
    quality: z
      .int(QUALITY_MESSAGE)
      .min(1, QUALITY_MESSAGE)
      .max(MAX_QUALITY, QUALITY_MESSAGE)
      .nullable()
      .optional(),
  },
  'Dados inválidos.',
);

export const recipeSchema: z.ZodType<Recipe> = z.object(
  {
    yield: quantitySchema(
      'Informe quanto a receita faz, maior que zero e com até três casas decimais.',
    ),
    items: z
      .array(
        z.object(
          {
            productId: z.uuid('Escolha o insumo.'),
            quantity: recipeQuantitySchema(
              'Informe a quantidade, maior que zero e com até seis casas decimais.',
            ),
          },
          'Informe o insumo e a quantidade.',
        ),
        ITEMS_MESSAGE,
      )
      .min(1, ITEMS_MESSAGE)
      .max(MAX_ITEMS, ITEMS_MESSAGE)
      .refine(
        (items) => new Set(items.map((item) => item.productId.toLowerCase())).size === items.length,
        'Cada insumo entra uma vez só. Some as quantidades.',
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
const FOR_SALE = {
  description: 'Se a empresa vende. É insumo o que está na ficha técnica de outro, vendido ou não',
};
const PRICE = {
  type: String,
  nullable: true,
  example: '45.90',
  description: 'Texto, com ponto e até duas casas decimais. Nulo se muda a cada venda',
};

class ProductContent {
  @ApiProperty({ ...QUANTITY_API, example: '0.3' })
  quantity!: string;

  @ApiProperty({ enum: CONTENT_UNITS })
  unit!: string;
}

const CONTENT = {
  type: ProductContent,
  nullable: true,
  description: 'Quanto há em cada unidade, como 0.3 litro. Só no que se conta inteiro',
};

const LITER_WEIGHT = {
  type: String,
  nullable: true,
  example: '1.03',
  description: 'Quantos quilos tem um litro. Só no que se pesa; nulo vale 1',
};

const COST = {
  type: String,
  nullable: true,
  example: '400.00',
  description: 'Quanto custa para a empresa. Nulo usa o preço do fornecedor principal',
};

const PROFIT_PERCENT = {
  ...PROFIT_PERCENT_API,
  nullable: true,
  description: `${PROFIT_PERCENT_API.description}. Nulo usa o da empresa`,
};

const TRACKS_STOCK = {
  description: 'Falso no que só tem custo: não há saldo, falta, previsão nem aviso',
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

  @ApiProperty({ ...FOR_SALE, required: false, default: true })
  forSale?: boolean;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;

  @ApiProperty({ ...TRACKS_STOCK, required: false, default: true })
  tracksStock?: boolean;

  @ApiProperty({ ...COST, required: false })
  cost?: string | null;

  @ApiProperty({ ...PROFIT_PERCENT, required: false })
  profitPercent?: string | null;

  @ApiProperty({ ...UNIT, required: false, default: 'UNIT' })
  unit?: string;

  @ApiProperty({ ...CONTENT, required: false })
  content?: ProductContent | null;

  @ApiProperty({ ...LITER_WEIGHT, required: false })
  literWeight?: string | null;

  @ApiProperty({ ...MIN_STOCK, required: false })
  minStock?: string | null;

  @ApiProperty(SUPPLIER)
  supplierId?: string | null;
}

export class PurchasedProductRequest extends PickType(NewProductRequest, [
  'kind',
  'forSale',
  'name',
  'unit',
]) {}

/** Só muda o que vier. Preço nulo apaga o que havia. */
export class ProductChangeRequest {
  @ApiProperty({ ...KIND, required: false })
  kind?: ProductKind;

  @ApiProperty({ ...FOR_SALE, required: false })
  forSale?: boolean;

  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;

  @ApiProperty({ ...TRACKS_STOCK, required: false })
  tracksStock?: boolean;

  @ApiProperty({ ...COST, required: false })
  cost?: string | null;

  @ApiProperty({ ...PROFIT_PERCENT, required: false })
  profitPercent?: string | null;

  @ApiProperty({ ...UNIT, required: false, description: 'Não muda depois de usada' })
  unit?: string;

  @ApiProperty({ ...CONTENT, required: false })
  content?: ProductContent | null;

  @ApiProperty({ ...LITER_WEIGHT, required: false })
  literWeight?: string | null;

  @ApiProperty({ ...MIN_STOCK, required: false })
  minStock?: string | null;

  @ApiProperty(SUPPLIER)
  supplierId?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

class RecipeItemData {
  @ApiProperty({ format: 'uuid', description: 'Produto ou serviço que entra na ficha técnica' })
  productId!: string;

  @ApiProperty({
    example: '0.5',
    description: 'Na unidade do produto que entra. Texto, com ponto e até seis casas decimais',
  })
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

class MovementInvoice {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  number!: string | null;
}

class MovementVehicle {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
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

  @ApiProperty({ type: MovementInvoice, nullable: true, description: 'A nota de compra' })
  purchaseInvoice!: MovementInvoice | null;

  @ApiProperty({ type: MovementVehicle, nullable: true, description: 'O veículo da troca' })
  vehicle!: MovementVehicle | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

class MovedProduct {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ProductUnit, enumName: 'ProductUnit' })
  unit!: ProductUnit;
}

class ProductMovementResponse extends StockMovementResponse {
  @ApiProperty({ type: MovedProduct })
  product!: MovedProduct;
}

export class StockMonthResponse {
  @ApiProperty({ description: 'Quantos movimentos houve no mês' })
  count!: number;

  @ApiProperty({ type: [ProductMovementResponse], description: 'Os dez mais novos do mês' })
  latest!: ProductMovementResponse[];
}

export class PackageData {
  @ApiProperty({ maxLength: MAX_PACKAGE, example: 'caixa' })
  name!: string;

  @ApiProperty({ ...QUANTITY_API, example: '12', description: 'Quanto entra no estoque com cada' })
  quantity!: string;
}

export const PACKAGE = {
  type: PackageData,
  nullable: true,
  description: 'Nulo se é vendido na unidade do estoque',
};
export const PACKAGE_PRICE = {
  type: String,
  nullable: true,
  example: '45.90',
  description: 'De cada embalagem ou, sem ela, de cada unidade do estoque',
};
const MIN_QUANTITY = {
  type: String,
  nullable: true,
  example: '2',
  description: 'O mínimo que vende, em embalagens ou, sem elas, na unidade do estoque',
};
const DELIVERY_DAYS = {
  type: 'integer',
  nullable: true,
  minimum: 0,
  maximum: MAX_DELIVERY_DAYS,
  description: 'Dias entre o pedido e a entrega',
} as const;

const QUALITY = {
  type: 'integer',
  nullable: true,
  minimum: 1,
  maximum: MAX_QUALITY,
  description: 'Nota da empresa para o produto deste fornecedor',
} as const;

/** O que não vier fica em branco, menos a qualidade, que fica como estava. */
export class SupplierTermsRequest {
  @ApiProperty({ ...PACKAGE, required: false })
  package?: PackageData | null;

  @ApiProperty({ ...PACKAGE_PRICE, required: false })
  price?: string | null;

  @ApiProperty({ ...MIN_QUANTITY, required: false })
  minQuantity?: string | null;

  @ApiProperty({ ...DELIVERY_DAYS, required: false })
  deliveryDays?: number | null;

  @ApiProperty({ ...QUALITY, required: false })
  quality?: number | null;
}

class MainSupplier {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class ProductSupplier extends MainSupplier {
  @ApiProperty(PACKAGE)
  package!: PackageData | null;

  @ApiProperty(PACKAGE_PRICE)
  price!: string | null;

  @ApiProperty(MIN_QUANTITY)
  minQuantity!: string | null;

  @ApiProperty(DELIVERY_DAYS)
  deliveryDays!: number | null;

  @ApiProperty(QUALITY)
  quality!: number | null;
}

const UNIT_COST = {
  type: String,
  nullable: true,
  example: '0.04',
  description: 'Em reais, com até seis casas decimais. Nulo se falta algum custo',
};

class RecipeItemCost {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty(UNIT_COST)
  cost!: string | null;
}

class ProductCosting {
  @ApiProperty(UNIT_COST)
  unit!: string | null;

  @ApiProperty({ type: [RecipeItemCost], description: 'De cada insumo, para uma unidade' })
  items!: RecipeItemCost[];
}

class ProductForecast {
  @ApiProperty({ ...QUANTITY_API, description: 'Quanto sai por dia, em média' })
  daily!: string;

  @ApiProperty({ type: 'integer', description: 'Dias desde a primeira saída, até 90' })
  historyDays!: number;

  @ApiProperty({ description: 'Se ainda há pouco histórico' })
  isInitial!: boolean;

  @ApiProperty({ type: 'integer', description: 'Prazo para repor usado na conta' })
  deliveryDays!: number;

  @ApiProperty({ type: 'integer', description: 'Quantos dias o estoque ideal cobre' })
  coverDays!: number;

  @ApiProperty({ ...QUANTITY_API, description: 'Repor ao chegar a esta quantidade' })
  reorderAt!: string;

  @ApiProperty({ ...QUANTITY_API, description: 'Estoque ideal: até quanto repor' })
  ideal!: string;
}

export class ProductResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(KIND)
  kind!: ProductKind;

  @ApiProperty(FOR_SALE)
  forSale!: boolean;

  @ApiProperty()
  name!: string;

  @ApiProperty(PRICE)
  price!: string | null;

  @ApiProperty(TRACKS_STOCK)
  tracksStock!: boolean;

  @ApiProperty(COST)
  cost!: string | null;

  @ApiProperty(PROFIT_PERCENT)
  profitPercent!: string | null;

  @ApiProperty({ type: ProductCosting, description: 'Calculado pela ficha técnica, se houver' })
  costing!: ProductCosting;

  @ApiProperty(UNIT)
  unit!: ProductUnit;

  @ApiProperty(CONTENT)
  content!: ProductContent | null;

  @ApiProperty(LITER_WEIGHT)
  literWeight!: string | null;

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

  @ApiProperty({
    type: ProductForecast,
    nullable: true,
    description:
      'Calculada pelo que foi vendido e usado. Nula com saídas em menos de 3 dos últimos 90 dias',
  })
  forecast!: ProductForecast | null;

  @ApiProperty({ type: MainSupplier, nullable: true, description: 'Fornecedor principal' })
  supplier!: MainSupplier | null;

  @ApiProperty({ type: [ProductSupplier], description: 'Todos, com o principal, por nome' })
  suppliers!: ProductSupplier[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty()
  archived!: boolean;
}
