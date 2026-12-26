import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { QUANTITY_API, quantitySchema } from '../quantity.ts';
import { quoteTotal } from './quote-total.ts';
import type { NewQuote, QuoteChange, QuoteStatus } from './quotes.service.ts';

const MAX_ITEMS = 50;
const MAX_TEXT = 140;
const MAX_NOTES = 1000;
const ITEMS_MESSAGE = `Informe de 1 a ${MAX_ITEMS} itens.`;
const QUANTITY_MESSAGE = 'Informe a quantidade, maior que zero e com até três casas decimais.';
const PRICE_MESSAGE = 'Informe o preço em reais, com até duas casas decimais.';
const DISCOUNT_MESSAGE = 'Informe o desconto em reais, ou deixe em branco.';
const NOTES_MESSAGE = `As observações podem ter até ${MAX_NOTES} caracteres.`;
const MAX_TOTAL = new Prisma.Decimal('9999999999999.99');

const dateSchema = (message: string) =>
  z.iso.date(message).refine((date) => date >= '2000-01-01' && date <= '2099-12-31', message);

const positive = (message: string) =>
  moneySchema(message).refine((amount) => amount.gte(0), message);

const itemSchema = z.object(
  {
    description: lineSchema(
      MAX_TEXT,
      `Descreva o produto ou serviço, com até ${MAX_TEXT} caracteres.`,
    ),
    productId: z.uuid('Produto inválido.').nullable().default(null),
    quantity: quantitySchema(QUANTITY_MESSAGE),
    unitPrice: positive(PRICE_MESSAGE),
  },
  'Informe a descrição, a quantidade e o preço de cada item.',
);

const quoteFields = {
  contactId: z.uuid('Escolha o cliente.'),
  issueDate: dateSchema('Informe a data do orçamento.'),
  validUntil: dateSchema('Informe até quando o orçamento vale, ou deixe em branco.')
    .nullable()
    .default(null),
  discount: positive(DISCOUNT_MESSAGE).default(new Prisma.Decimal(0)),
  notes: z
    .string(NOTES_MESSAGE)
    .transform((text) => text.replaceAll('\r\n', '\n').trim())
    // Aceita quebra de linha, e nenhum outro caractere de controle.
    .refine((text) => text.length <= MAX_NOTES && /^(\n|\P{Cc})*$/u.test(text), NOTES_MESSAGE)
    .transform((text) => text || null)
    .nullable()
    .default(null),
  vehicleId: z.uuid('Escolha o veículo.').toLowerCase().nullable().optional(),
  items: z.array(itemSchema, ITEMS_MESSAGE).min(1, ITEMS_MESSAGE).max(MAX_ITEMS, ITEMS_MESSAGE),
};

/** Só confere um campo contra o outro quando cada um já é válido sozinho. */
const when = ({ issues }: { issues: unknown[] }) => issues.length === 0;

const consistent = <Data extends QuoteChange>(schema: z.ZodType<Data>) =>
  schema
    .refine(({ issueDate, validUntil }) => !validUntil || validUntil >= issueDate, {
      message: 'A validade não pode ser antes da data do orçamento.',
      when,
    })
    .refine(({ items, discount }) => quoteTotal(items, discount).gt(0), {
      message: 'O total do orçamento precisa ser maior que zero.',
      when,
    })
    .refine(({ items, discount }) => quoteTotal(items, discount).lte(MAX_TOTAL), {
      message: 'O total do orçamento é alto demais.',
      when,
    });

export const newQuoteSchema: z.ZodType<NewQuote> = consistent(
  z.object({ id: z.uuid('Identificador inválido.'), ...quoteFields }, 'Dados inválidos.'),
);

export const quoteChangeSchema: z.ZodType<QuoteChange> = consistent(
  z.object(quoteFields, 'Dados inválidos.'),
);

const STATUSES = ['OPEN', 'APPROVED', 'DECLINED'] as const satisfies QuoteStatus[];
export const statusSchema: z.ZodType<QuoteStatus> = z.enum(STATUSES, 'Situação inválida.');

class QuoteItemData {
  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Produto escolhido da lista. A venda baixa o estoque dele',
  })
  productId?: string | null;

  @ApiProperty(QUANTITY_API)
  quantity!: string;

  @ApiProperty({ example: '45.90', description: 'Texto, com ponto e até duas casas decimais' })
  unitPrice!: string;
}

export class QuoteChangeRequest {
  @ApiProperty({ format: 'uuid', description: 'Cliente' })
  contactId!: string;

  @ApiProperty({ format: 'date' })
  issueDate!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    required: false,
    description: 'Último dia em que vale',
  })
  validUntil?: string | null;

  @ApiProperty({ example: '10.00', required: false, description: 'Abatido da soma dos itens' })
  discount?: string;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Veículo das viagens. Sem o campo, vale o principal',
  })
  vehicleId?: string | null;

  @ApiProperty({ type: [QuoteItemData], minItems: 1, maxItems: MAX_ITEMS })
  items!: QuoteItemData[];
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewQuoteRequest extends QuoteChangeRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;
}

class QuoteItemResponse extends QuoteItemData {
  @ApiProperty({ example: '68.85' })
  total!: string;
}

class QuoteContact {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'CPF ou CNPJ, sem pontuação' })
  document!: string | null;
}

class QuoteSale {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se já recebida' })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se a receber' })
  titleId!: string | null;

  @ApiProperty({ format: 'date', description: 'Dia da venda' })
  date!: string;
}

class QuoteVehicle {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class ResultPerKm {
  @ApiProperty({ example: '120.5', description: 'Km das viagens' })
  kilometers!: string;

  @ApiProperty({ example: '2.5', description: 'Em reais, com até seis casas decimais' })
  price!: string;

  @ApiProperty({ example: '0.672' })
  cost!: string;

  @ApiProperty({ example: '1.828' })
  profit!: string;
}

class QuoteResult {
  @ApiProperty({ example: '55.20', description: 'Soma dos custos conhecidos' })
  cost!: string;

  @ApiProperty({ example: '128.65', description: 'Total menos o custo' })
  profit!: string;

  @ApiProperty({ type: ResultPerKm, nullable: true, description: 'Nulo se não há viagem' })
  perKm!: ResultPerKm | null;

  @ApiProperty({ type: [String], description: 'Itens sem custo conhecido, que ficaram de fora' })
  withoutCost!: string[];
}

export class QuoteResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Sequencial em cada empresa' })
  number!: number;

  @ApiProperty({ enum: STATUSES })
  status!: QuoteStatus;

  @ApiProperty({ type: QuoteContact })
  contact!: QuoteContact;

  @ApiProperty({ format: 'date' })
  issueDate!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  validUntil!: string | null;

  @ApiProperty({ example: '0.00' })
  discount!: string;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ type: QuoteVehicle, nullable: true, description: 'Só nas viagens' })
  vehicle!: QuoteVehicle | null;

  @ApiProperty({ type: [QuoteItemResponse] })
  items!: QuoteItemResponse[];

  @ApiProperty({ example: '1234.56', description: 'Soma dos itens, menos o desconto' })
  total!: string;

  @ApiProperty({
    type: QuoteResult,
    description: 'Só para a empresa: com o custo de hoje ou, depois de vendido, o do dia da venda',
  })
  result!: QuoteResult;

  @ApiProperty({ type: QuoteSale, nullable: true, description: 'Só nos aprovados' })
  sale!: QuoteSale | null;
}
