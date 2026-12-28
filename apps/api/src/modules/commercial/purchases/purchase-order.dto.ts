import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductUnit } from '../../../generated/prisma/enums.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { newPurchaseSchema, PurchaseRequest } from '../../financial/index.ts';
import {
  PACKAGE,
  PACKAGE_PRICE,
  PackageData,
  packagePriceSchema,
  packageSchema,
} from '../products/product.dto.ts';
import { QUANTITY_API, quantityOrZeroSchema, quantitySchema } from '../quantity.ts';
import type { NewPurchaseOrder, PurchaseOrderStatus, Receipt } from './purchase-orders.service.ts';

const MAX_ITEMS = 50;
const MAX_NOTES = 1000;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} itens.`;
const NOTES_MESSAGE = `As observações podem ter até ${MAX_NOTES} caracteres.`;
const QUANTITY_MESSAGE = 'Informe a quantidade, maior que zero e com até três casas decimais.';

const productId = z.uuid('Escolha o produto.').toLowerCase();
const ITEM_MESSAGE = 'Informe o produto e a quantidade.';

const itemsOf = <Item extends z.ZodType<{ productId: string }>>(item: Item) =>
  z
    .array(item, ITEMS_MESSAGE)
    .min(1, ITEMS_MESSAGE)
    .max(MAX_ITEMS, ITEMS_MESSAGE)
    .refine(
      (list) => new Set(list.map(({ productId }) => productId)).size === list.length,
      'Cada produto entra uma vez só. Some as quantidades.',
    );

const orderItem = z
  .object(
    {
      productId,
      quantity: quantitySchema(QUANTITY_MESSAGE),
      package: packageSchema.default(null),
      price: packagePriceSchema.default(null),
    },
    ITEM_MESSAGE,
  )
  .refine(({ quantity, package: pack }) => !pack || quantity.mod(pack.quantity).isZero(), {
    message: 'Peça embalagens inteiras do fornecedor.',
    when: ({ issues }) => issues.length === 0,
  });

const receivedItem = z.object(
  {
    productId,
    quantity: quantityOrZeroSchema('Informe quanto chegou, com até três casas decimais.'),
  },
  ITEM_MESSAGE,
);

export const newPurchaseOrderSchema: z.ZodType<NewPurchaseOrder> = z.object(
  {
    id: z.uuid('Identificador inválido.').toLowerCase(),
    contactId: z.uuid('Escolha o fornecedor.').toLowerCase().nullable().default(null),
    notes: z
      .string(NOTES_MESSAGE)
      .trim()
      .max(MAX_NOTES, NOTES_MESSAGE)
      .transform((text) => text || null)
      .nullable()
      .default(null),
    freight: positiveOrZeroMoneySchema(
      'Informe o frete em reais, com até duas casas decimais, ou deixe em branco.',
    )
      .nullable()
      .default(null),
    items: itemsOf(orderItem),
  },
  'Dados inválidos.',
);

export const receiptSchema: z.ZodType<Receipt> = z.object(
  {
    items: itemsOf(receivedItem),
    expense: newPurchaseSchema.nullable().default(null),
  },
  'Dados inválidos.',
);

class ReceivedItemRequest {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty(QUANTITY_API)
  quantity!: string;
}

class OrderItemRequest extends ReceivedItemRequest {
  @ApiProperty({ ...PACKAGE, required: false })
  package?: PackageData | null;

  @ApiProperty({ ...PACKAGE_PRICE, required: false })
  price?: string | null;
}

const FREIGHT = {
  type: String,
  nullable: true,
  example: '20.00',
  description: 'Quanto o fornecedor cobra para entregar',
};

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewPurchaseOrderRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Fornecedor. Vira o principal dos produtos que não têm um',
  })
  contactId?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;

  @ApiProperty({ ...FREIGHT, required: false })
  freight?: string | null;

  @ApiProperty({ type: [OrderItemRequest], minItems: 1, maxItems: MAX_ITEMS })
  items!: OrderItemRequest[];
}

export class ReceiptRequest {
  @ApiProperty({
    type: [ReceivedItemRequest],
    description: 'Quanto chegou de cada item do pedido, zero se não veio',
  })
  items!: ReceivedItemRequest[];

  @ApiProperty({
    type: PurchaseRequest,
    nullable: true,
    required: false,
    description: 'Despesa a registrar no Financeiro',
  })
  expense?: PurchaseRequest | null;
}

export class Supplier {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class OrderItem {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ProductUnit, enumName: 'ProductUnit' })
  unit!: ProductUnit;

  @ApiProperty(QUANTITY_API)
  quantity!: string;

  @ApiProperty(PACKAGE)
  package!: PackageData | null;

  @ApiProperty(PACKAGE_PRICE)
  price!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Nulo enquanto não chega' })
  receivedQuantity!: string | null;
}

export class Expense {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se já paga' })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se a pagar' })
  titleId!: string | null;
}

class DeliveringInvoice {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  number!: string | null;
}

export class PurchaseOrderResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Sequencial na empresa' })
  number!: number;

  @ApiProperty({ enum: ['OPEN', 'RECEIVED', 'CANCELLED'] })
  status!: PurchaseOrderStatus;

  @ApiProperty({ type: Supplier, nullable: true })
  supplier!: Supplier | null;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty(FREIGHT)
  freight!: string | null;

  @ApiProperty({ type: [OrderItem] })
  items!: OrderItem[];

  @ApiProperty({ type: Expense, nullable: true })
  expense!: Expense | null;

  @ApiProperty({ type: DeliveringInvoice, nullable: true, description: 'Nota que entregou' })
  invoice!: DeliveringInvoice | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  receivedAt!: string | null;
}
