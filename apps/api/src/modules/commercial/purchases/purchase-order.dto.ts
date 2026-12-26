import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductUnit } from '../../../generated/prisma/enums.ts';
import { newPurchaseSchema, PurchaseRequest } from '../../financial/index.ts';
import { QUANTITY_API, quantityOrZeroSchema, quantitySchema } from '../quantity.ts';
import type { NewPurchaseOrder, PurchaseOrderStatus, Receipt } from './purchase-orders.service.ts';

const MAX_ITEMS = 50;
const MAX_NOTES = 1000;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} itens.`;
const NOTES_MESSAGE = `As observações podem ter até ${MAX_NOTES} caracteres.`;
const QUANTITY_MESSAGE = 'Informe a quantidade, maior que zero e com até três casas decimais.';

const items = (quantity: ReturnType<typeof quantityOrZeroSchema>) =>
  z
    .array(
      z.object(
        { productId: z.uuid('Escolha o produto.').toLowerCase(), quantity },
        'Informe o produto e a quantidade.',
      ),
      ITEMS_MESSAGE,
    )
    .min(1, ITEMS_MESSAGE)
    .max(MAX_ITEMS, ITEMS_MESSAGE)
    .refine(
      (list) => new Set(list.map(({ productId }) => productId)).size === list.length,
      'Cada produto entra uma vez só. Some as quantidades.',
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
    items: items(quantitySchema(QUANTITY_MESSAGE)),
  },
  'Dados inválidos.',
);

export const receiptSchema: z.ZodType<Receipt> = z.object(
  {
    items: items(quantityOrZeroSchema('Informe quanto chegou, com até três casas decimais.')),
    expense: newPurchaseSchema.nullable().default(null),
  },
  'Dados inválidos.',
);

class OrderItemRequest {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty(QUANTITY_API)
  quantity!: string;
}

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

  @ApiProperty({ type: [OrderItemRequest], minItems: 1, maxItems: MAX_ITEMS })
  items!: OrderItemRequest[];
}

export class ReceiptRequest {
  @ApiProperty({
    type: [OrderItemRequest],
    description: 'Quanto chegou de cada item do pedido, zero se não veio',
  })
  items!: OrderItemRequest[];

  @ApiProperty({
    type: PurchaseRequest,
    nullable: true,
    required: false,
    description: 'Despesa a registrar no Financeiro',
  })
  expense?: PurchaseRequest | null;
}

class Supplier {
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

  @ApiProperty({ type: String, nullable: true, description: 'Nulo enquanto não chega' })
  receivedQuantity!: string | null;
}

class Expense {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se já paga' })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se a pagar' })
  titleId!: string | null;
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

  @ApiProperty({ type: [OrderItem] })
  items!: OrderItem[];

  @ApiProperty({ type: Expense, nullable: true })
  expense!: Expense | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  receivedAt!: string | null;
}
