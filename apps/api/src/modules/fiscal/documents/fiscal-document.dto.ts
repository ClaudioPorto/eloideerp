import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { FiscalDocumentKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { QUANTITY_API, quantitySchema, quoteTotal } from '../../commercial/index.ts';
import { cleanAccessKey } from './access-key.ts';
import type {
  DocumentChange,
  DocumentStatus,
  Issue,
  NewDocument,
} from './fiscal-documents.service.ts';
import { PENDING, type Pending } from './pending.ts';

const MAX_ITEMS = 50;
const MAX_TEXT = 140;
const MAX_NOTES = 1000;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} itens.`;
const NOTES_MESSAGE = `As informações complementares podem ter até ${MAX_NOTES} caracteres.`;
const KEY_MESSAGE = 'Cole a chave de acesso que está na nota.';
const MAX_TOTAL = new Prisma.Decimal('9999999999999.99');

const pastDate = (message: string) =>
  z.iso.date(message).refine((date) => date >= '2000-01-01' && date <= todayInBrazil(), message);

const positive = (message: string) =>
  moneySchema(message).refine((amount) => amount.gte(0), message);

const itemSchema = z.object(
  {
    description: lineSchema(
      MAX_TEXT,
      `Descreva o produto ou serviço, com até ${MAX_TEXT} caracteres.`,
    ),
    productId: z.uuid('Produto inválido.').toLowerCase().nullable().default(null),
    quantity: quantitySchema('Informe a quantidade, maior que zero e com até três casas decimais.'),
    unitPrice: positive('Informe o preço em reais, com até duas casas decimais.'),
  },
  'Informe a descrição, a quantidade e o preço de cada item.',
);

const fields = {
  kind: z.enum(FiscalDocumentKind, 'Escolha o tipo da nota.'),
  contactId: z.uuid('Escolha o cliente.').toLowerCase().nullable().default(null),
  competenceDate: pastDate('Informe o dia do serviço ou da venda, até hoje.'),
  serviceCode: z
    .string('Código do serviço inválido.')
    .transform((code) => code.replace(/[\s.]/g, ''))
    .refine(
      (code) => /^(\d{6})?$/.test(code),
      'O código do serviço tem seis números, como 14.01.01.',
    )
    .transform((code) => code || null)
    .nullable()
    .default(null),
  discount: positive('Informe o desconto em reais, ou deixe em branco.').default(
    new Prisma.Decimal(0),
  ),
  notes: z
    .string(NOTES_MESSAGE)
    .transform((text) => text.replaceAll('\r\n', '\n').trim())
    // Aceita quebra de linha, e nenhum outro caractere de controle.
    .refine((text) => text.length <= MAX_NOTES && /^(\n|\P{Cc})*$/u.test(text), NOTES_MESSAGE)
    .transform((text) => text || null)
    .nullable()
    .default(null),
  items: z.array(itemSchema, ITEMS_MESSAGE).min(1, ITEMS_MESSAGE).max(MAX_ITEMS, ITEMS_MESSAGE),
};

/** Só confere um campo contra o outro quando cada um já é válido sozinho. */
const when = ({ issues }: { issues: unknown[] }) => issues.length === 0;

const consistent = <Data extends DocumentChange>(schema: z.ZodType<Data>) =>
  schema
    .refine(({ kind, serviceCode }) => kind === 'NFSE' || !serviceCode, {
      message: 'O código do serviço é só da nota de serviço.',
      when,
    })
    .refine(({ items, discount }) => quoteTotal(items, discount).gt(0), {
      message: 'O total da nota precisa ser maior que zero.',
      when,
    })
    .refine(({ items, discount }) => quoteTotal(items, discount).lte(MAX_TOTAL), {
      message: 'O total da nota é alto demais.',
      when,
    });

export const newDocumentSchema: z.ZodType<NewDocument> = consistent(
  z.object(
    {
      id: z.uuid('Identificador inválido.'),
      quoteId: z.uuid('Orçamento inválido.').toLowerCase().nullable().default(null),
      ...fields,
    },
    'Dados inválidos.',
  ),
);

export const documentChangeSchema: z.ZodType<DocumentChange> = consistent(
  z.object(fields, 'Dados inválidos.'),
);

export const issueSchema: z.ZodType<Issue> = z.object(
  {
    accessKey: z.string(KEY_MESSAGE).max(100, KEY_MESSAGE).transform(cleanAccessKey),
    issuedOn: pastDate('Informe o dia em que a nota foi emitida, até hoje.'),
  },
  'Dados inválidos.',
);

export const cancellationSchema: z.ZodType<{ cancelledOn: string | null }> = z.object(
  {
    cancelledOn: pastDate('Informe o dia em que a nota foi cancelada, até hoje.').nullable(),
  },
  'Dados inválidos.',
);

const STATUSES = ['DRAFT', 'ISSUED', 'CANCELLED'] as const satisfies DocumentStatus[];

class DocumentItemData {
  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, required: false })
  productId?: string | null;

  @ApiProperty(QUANTITY_API)
  quantity!: string;

  @ApiProperty({ example: '45.90', description: 'Texto, com ponto e até duas casas decimais' })
  unitPrice!: string;
}

export class DocumentChangeRequest {
  @ApiProperty({ enum: FiscalDocumentKind })
  kind!: FiscalDocumentKind;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Cliente. Nulo se ele não se identificou',
  })
  contactId?: string | null;

  @ApiProperty({ format: 'date', description: 'Dia do serviço ou da venda' })
  competenceDate!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    example: '140101',
    description: 'Código de tributação nacional, só na NFS-e',
  })
  serviceCode?: string | null;

  @ApiProperty({ example: '10.00', required: false, description: 'Abatido da soma dos itens' })
  discount?: string;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;

  @ApiProperty({ type: [DocumentItemData], minItems: 1, maxItems: MAX_ITEMS })
  items!: DocumentItemData[];
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewDocumentRequest extends DocumentChangeRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Orçamento aprovado que originou a nota',
  })
  quoteId?: string | null;
}

export class IssueRequest {
  @ApiProperty({ description: '50 posições na NFS-e e 44 nas outras' })
  accessKey!: string;

  @ApiProperty({ format: 'date', description: 'No mesmo mês que está na chave' })
  issuedOn!: string;
}

export class CancellationRequest {
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Nulo desfaz' })
  cancelledOn!: string | null;
}

class DocumentItemResponse extends DocumentItemData {
  @ApiProperty({ example: '68.85' })
  total!: string;
}

class DocumentContact {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'CPF ou CNPJ, sem pontuação' })
  document!: string | null;
}

export class DocumentResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: FiscalDocumentKind })
  kind!: FiscalDocumentKind;

  @ApiProperty({ enum: STATUSES })
  status!: DocumentStatus;

  @ApiProperty({ type: DocumentContact, nullable: true })
  contact!: DocumentContact | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  quoteId!: string | null;

  @ApiProperty({ format: 'date' })
  competenceDate!: string;

  @ApiProperty({ type: String, nullable: true, example: '140101' })
  serviceCode!: string | null;

  @ApiProperty({ example: '0.00' })
  discount!: string;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ type: [DocumentItemResponse] })
  items!: DocumentItemResponse[];

  @ApiProperty({ example: '1234.56', description: 'Soma dos itens, menos o desconto' })
  total!: string;

  @ApiProperty({ enum: PENDING, isArray: true, description: 'O que falta para emitir' })
  pending!: Pending[];

  @ApiProperty({ type: String, nullable: true, description: 'Número da nota, lido da chave' })
  number!: string | null;

  @ApiProperty({ type: String, nullable: true })
  accessKey!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  issuedOn!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  cancelledOn!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
