import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import {
  ProductKind,
  ProductUnit,
  PurchaseInvoiceSource,
} from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import {
  newSupplierSchema,
  NewSupplierRequest,
  scheduledPurchaseSchema,
  ScheduledPurchaseRequest,
} from '../../financial/index.ts';
import { PurchasedProductRequest, purchasedProductSchema } from '../products/product.dto.ts';
import { Expense, Supplier } from '../purchases/purchase-order.dto.ts';
import { quantitySchema } from '../quantity.ts';
import type { NewPurchaseInvoice } from './purchase-invoices.service.ts';

const MAX_ITEMS = 200;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} itens.`;
const DATE_MESSAGE = 'Informe a data da nota, até hoje.';
const TOTAL_MESSAGE = 'Informe o valor total da nota, maior que zero.';
const QUANTITY_MESSAGE =
  'Informe a quantidade de cada item, maior que zero e com até quatro casas decimais.';

/** Texto que a nota pode não trazer. */
const optionalLine = (maxLength: number, message: string) =>
  z.preprocess((value) => value || null, lineSchema(maxLength, message).nullable());

/** Com `id`, é um cadastro que já existe; sem, os dados de um novo. A mensagem é a do caso certo. */
const knownOrNew = <Known, New>(
  known: z.ZodType<Known>,
  created: z.ZodType<New>,
): z.ZodType<Known | New> =>
  z.unknown().transform((data, context) => {
    const isKnown = typeof data === 'object' && data !== null && 'id' in data;
    const result = (isKnown ? known : created).safeParse(data);
    if (result.success) return result.data;
    for (const { message, path } of result.error.issues) {
      context.addIssue({ code: 'custom', message, path });
    }
    return z.NEVER;
  });

const supplier = knownOrNew(
  z.object({
    id: z.uuid('Escolha o fornecedor.').toLowerCase(),
    document: z.string().nullable().default(null),
  }),
  newSupplierSchema,
);

const item = z.object(
  {
    code: optionalLine(60, 'O código do item pode ter até 60 caracteres.'),
    description: lineSchema(140, 'Informe a descrição de cada item, com até 140 caracteres.'),
    unit: optionalLine(20, 'A unidade do item pode ter até 20 caracteres.'),
    quantity: z
      .string(QUANTITY_MESSAGE)
      .regex(/^\d{1,9}(\.\d{1,4})?$/, QUANTITY_MESSAGE)
      .transform((value) => new Prisma.Decimal(value))
      .refine((quantity) => quantity.gt(0), QUANTITY_MESSAGE),
    unitsEach: quantitySchema(
      'Informe quanto vem em cada embalagem, maior que zero e com até três casas decimais.',
    ),
    total: positiveOrZeroMoneySchema('Informe o valor de cada item, com até duas casas decimais.'),
    product: knownOrNew(
      z.object({ id: z.uuid('Escolha o produto.').toLowerCase() }),
      purchasedProductSchema,
    ).nullable(),
  },
  'Informe os dados de cada item.',
);

export const newPurchaseInvoiceSchema: z.ZodType<NewPurchaseInvoice> = z
  .object(
    {
      id: z.uuid('Identificador inválido.').toLowerCase(),
      source: z.enum(PurchaseInvoiceSource, 'Informe de onde vieram os dados.'),
      accessKey: z
        .string()
        .regex(/^(\d{6}[\dA-Z]{12}\d{26}|[\dA-Z]{50})$/, 'A chave de acesso não está completa.')
        .nullable()
        .default(null),
      number: optionalLine(20, 'O número da nota pode ter até 20 caracteres.'),
      series: optionalLine(10, 'A série da nota pode ter até 10 caracteres.'),
      issueDate: z.iso
        .date(DATE_MESSAGE)
        .refine((date) => date >= '2000-01-01' && date <= todayInBrazil(), DATE_MESSAGE),
      total: positiveOrZeroMoneySchema(TOTAL_MESSAGE).refine((total) => total.gt(0), TOTAL_MESSAGE),
      supplier,
      purchaseOrderId: z.uuid('Escolha o pedido.').toLowerCase().nullable().default(null),
      items: z.array(item, ITEMS_MESSAGE).min(1, ITEMS_MESSAGE).max(MAX_ITEMS, ITEMS_MESSAGE),
      expense: scheduledPurchaseSchema.nullable().default(null),
    },
    'Dados inválidos.',
  )
  .refine(({ total, expense }) => !expense || expense.amount.equals(total), {
    message: 'O valor da despesa precisa ser o total da nota.',
    when: ({ issues }) => issues.length === 0,
  });

const ACCESS_KEY = {
  type: String,
  nullable: true,
  description: '44 caracteres na NF-e e na NFC-e, 50 na NFS-e nacional. Pode ter letras',
};
const SOURCE = { enum: PurchaseInvoiceSource, enumName: 'PurchaseInvoiceSource' };
const TOTAL = { example: '120.50', description: 'Texto, com ponto e até duas casas decimais' };
const OPTIONAL_TEXT = { type: String, nullable: true };

class KnownReference {
  @ApiProperty({ format: 'uuid' })
  id!: string;
}

class KnownSupplier extends KnownReference {
  @ApiProperty({
    ...{ type: String, nullable: true, required: false },
    description: 'CNPJ ou CPF da nota: completa o cadastro que está sem',
  })
  document?: string | null;
}

class InvoiceItemData {
  @ApiProperty({ ...OPTIONAL_TEXT, description: 'Código do fornecedor' })
  code!: string | null;

  @ApiProperty({ maxLength: 140 })
  description!: string;

  @ApiProperty({ ...OPTIONAL_TEXT, example: 'CX', description: 'Como está na nota' })
  unit!: string | null;

  @ApiProperty({ example: '2', description: 'Na unidade da nota, com até quatro casas decimais' })
  quantity!: string;

  @ApiProperty({ example: '12', description: 'Quanto entra no estoque a cada unidade da nota' })
  unitsEach!: string;

  @ApiProperty({ ...TOTAL, description: 'Com o frete, os impostos e o desconto do item' })
  total!: string;
}

class InvoiceItemRequest extends InvoiceItemData {
  @ApiProperty({
    nullable: true,
    oneOf: [
      { $ref: getSchemaPath(KnownReference) },
      { $ref: getSchemaPath(PurchasedProductRequest) },
    ],
    description: 'Um que já existe, um para cadastrar ou nulo, que só conta no valor',
  })
  product!: KnownReference | PurchasedProductRequest | null;
}

class InvoiceData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(SOURCE)
  source!: PurchaseInvoiceSource;

  @ApiProperty(ACCESS_KEY)
  accessKey!: string | null;

  @ApiProperty(OPTIONAL_TEXT)
  number!: string | null;

  @ApiProperty(OPTIONAL_TEXT)
  series!: string | null;

  @ApiProperty({ format: 'date' })
  issueDate!: string;

  @ApiProperty(TOTAL)
  total!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
@ApiExtraModels(KnownReference, KnownSupplier, NewSupplierRequest, PurchasedProductRequest)
export class NewPurchaseInvoiceRequest extends InvoiceData {
  @ApiProperty({
    oneOf: [{ $ref: getSchemaPath(KnownSupplier) }, { $ref: getSchemaPath(NewSupplierRequest) }],
    description: 'Um que já existe ou os dados para achar pelo documento ou cadastrar',
  })
  supplier!: KnownSupplier | NewSupplierRequest;

  @ApiProperty({
    ...{ type: String, format: 'uuid', nullable: true, required: false },
    description: 'Pedido de compra em aberto que esta nota entrega',
  })
  purchaseOrderId?: string | null;

  @ApiProperty({ type: [InvoiceItemRequest], minItems: 1, maxItems: MAX_ITEMS })
  items!: InvoiceItemRequest[];

  @ApiProperty({
    ...{ type: ScheduledPurchaseRequest, nullable: true, required: false },
    description: 'Despesa no Financeiro, no valor da nota. Nula se já está lá',
  })
  expense?: ScheduledPurchaseRequest | null;
}

class InvoiceProduct {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ProductKind, enumName: 'ProductKind' })
  kind!: ProductKind;

  @ApiProperty({ enum: ProductUnit, enumName: 'ProductUnit' })
  unit!: ProductUnit;
}

class InvoiceItem extends InvoiceItemData {
  @ApiProperty({ type: InvoiceProduct, nullable: true })
  product!: InvoiceProduct | null;
}

class DeliveredOrder {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  number!: number;
}

export class PurchaseInvoiceResponse extends InvoiceData {
  @ApiProperty({ type: Supplier })
  supplier!: Supplier;

  @ApiProperty({ type: DeliveredOrder, nullable: true })
  purchaseOrder!: DeliveredOrder | null;

  @ApiProperty({ type: [InvoiceItem] })
  items!: InvoiceItem[];

  @ApiProperty({ type: Expense, nullable: true })
  expense!: Expense | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ description: 'Desfeita: o estoque e a despesa voltaram atrás' })
  cancelled!: boolean;
}
