import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { anyDateSchema, fields, MAX_TEXT, NamedReference } from '../entries/entry.dto.ts';
import type {
  LineEntry,
  LineMatch,
  LineSettlement,
  LineStatus,
  LineTransfer,
  NewStatement,
  RecordKind,
} from './bank-statements.service.ts';

/** O leitor do site corta o texto neste tamanho. */
const MAX_DESCRIPTION = 200;
const MAX_LINES = 2000;

const RECORD_KINDS = ['ENTRY', 'TRANSFER', 'INVOICE_PAYMENT'] as const satisfies RecordKind[];

const DATE_MESSAGE = 'O extrato tem uma data inválida.';
const AMOUNT_MESSAGE = 'O extrato tem um valor inválido.';
const COUNT_MESSAGE = `Importe de 1 a ${MAX_LINES} movimentos por vez. Se o extrato for maior, baixe um período menor.`;

export const accountIdSchema: z.ZodType<string> = fields.accountId;

export const newStatementSchema: z.ZodType<NewStatement> = z.object(
  {
    id: fields.id,
    accountId: fields.accountId,
    lines: z
      .array(
        z.object({
          date: anyDateSchema(DATE_MESSAGE),
          amount: moneySchema(AMOUNT_MESSAGE).refine((amount) => !amount.isZero(), AMOUNT_MESSAGE),
          description: lineSchema(MAX_DESCRIPTION, 'O extrato tem uma descrição inválida.'),
        }),
        COUNT_MESSAGE,
      )
      .min(1, COUNT_MESSAGE)
      .max(MAX_LINES, COUNT_MESSAGE),
    balance: z
      .object({ amount: moneySchema(AMOUNT_MESSAGE), date: anyDateSchema(DATE_MESSAGE) })
      .nullable()
      .default(null),
  },
  'Dados inválidos.',
);

const lineId = z.uuid('Identificador inválido.').toLowerCase();

export const matchesSchema: z.ZodType<{ matches: LineMatch[] }> = z.object(
  {
    matches: z
      .array(
        z.object({
          lineId,
          kind: z.enum(RECORD_KINDS, 'Tipo de registro inválido.'),
          recordId: lineId,
        }),
        'Escolha o que conferir.',
      )
      .min(1, 'Escolha o que conferir.')
      .max(MAX_LINES, `Confira até ${MAX_LINES} movimentos por vez.`)
      .refine(
        (matches) => new Set(matches.map((match) => match.lineId)).size === matches.length,
        'Cada movimento só pode ter uma resposta.',
      ),
  },
  'Dados inválidos.',
);

export const lineEntrySchema: z.ZodType<LineEntry> = z.object(
  {
    id: lineId,
    categoryId: fields.categoryId,
    contactId: fields.contactId,
    description: fields.description,
  },
  'Dados inválidos.',
);

export const lineTransferSchema: z.ZodType<LineTransfer> = z.object(
  { id: lineId, otherAccountId: z.uuid('Escolha a outra conta.').toLowerCase() },
  'Dados inválidos.',
);

export const lineSettlementSchema: z.ZodType<LineSettlement> = z.object(
  { id: lineId, titleId: z.uuid('Escolha a conta a pagar ou a receber.') },
  'Dados inválidos.',
);

const SIGNED = 'Texto, com ponto. Positivo entra na conta; negativo sai';

class StatementLineRequest {
  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ example: '-1234.56', description: SIGNED })
  amount!: string;

  @ApiProperty({ maxLength: MAX_DESCRIPTION })
  description!: string;
}

class StatementBalance {
  @ApiProperty({ example: '1234.56' })
  amount!: string;

  @ApiProperty({ format: 'date' })
  date!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewStatementRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ type: [StatementLineRequest], minItems: 1, maxItems: MAX_LINES })
  lines!: StatementLineRequest[];

  @ApiProperty({
    type: StatementBalance,
    nullable: true,
    required: false,
    description: 'Saldo que o banco informou, se o arquivo traz',
  })
  balance?: StatementBalance | null;
}

export class ImportedStatementResponse {
  @ApiProperty({ description: 'Movimentos novos' })
  added!: number;

  @ApiProperty({ description: 'Já estavam na conta, de outro extrato' })
  repeated!: number;

  @ApiProperty({ description: 'Anteriores ao saldo inicial da conta ou futuros' })
  skipped!: number;
}

class LineMatchRequest {
  @ApiProperty({ format: 'uuid' })
  lineId!: string;

  @ApiProperty({ enum: RECORD_KINDS })
  kind!: RecordKind;

  @ApiProperty({ format: 'uuid', description: 'Registro da mesma conta e do mesmo valor' })
  recordId!: string;
}

export class MatchesRequest {
  @ApiProperty({ type: [LineMatchRequest] })
  matches!: LineMatchRequest[];
}

export class LineEntryRequest {
  @ApiProperty({ format: 'uuid', description: 'Identificador do lançamento que será criado' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  categoryId!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, required: false })
  contactId?: string | null;

  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;
}

export class LineTransferRequest {
  @ApiProperty({ format: 'uuid', description: 'Identificador da transferência que será criada' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'De onde veio ou para onde foi o dinheiro' })
  otherAccountId!: string;
}

export class LineSettlementRequest {
  @ApiProperty({ format: 'uuid', description: 'Identificador do pagamento que será criado' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  titleId!: string;
}

class MovementResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ example: '-1234.56', description: SIGNED })
  amount!: string;

  @ApiProperty()
  description!: string;
}

export class RecordResponse extends MovementResponse {
  @ApiProperty({ enum: RECORD_KINDS })
  kind!: RecordKind;
}

class OpenTitleResponse extends MovementResponse {
  @ApiProperty({ format: 'date', description: 'Vencimento' })
  declare date: string;

  @ApiProperty({ type: NamedReference, nullable: true })
  contact!: NamedReference | null;
}

class LineResponse extends MovementResponse {
  @ApiProperty({ enum: ['PENDING', 'MATCHED', 'IGNORED'] })
  status!: LineStatus;

  @ApiProperty({ type: RecordResponse, nullable: true, description: 'O que a linha é' })
  record!: RecordResponse | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Qual de `records` parece ser o mesmo movimento',
  })
  suggestedId!: string | null;

  @ApiProperty({ type: [RecordResponse], description: 'Registros de mesmo valor, sem linha' })
  records!: RecordResponse[];

  @ApiProperty({ type: [OpenTitleResponse], description: 'Contas em aberto de mesmo valor' })
  titles!: OpenTitleResponse[];
}

class StatementResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date' })
  startDate!: string;

  @ApiProperty({ format: 'date' })
  endDate!: string;

  @ApiProperty({ format: 'date-time' })
  importedAt!: string;

  @ApiProperty({ description: 'Movimentos que vieram deste extrato' })
  lineCount!: number;
}

class BalanceComparison {
  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ example: '1234.56' })
  bank!: string;

  @ApiProperty({ example: '1234.56', description: 'Calculado pelos registros, no mesmo dia' })
  recorded!: string;

  @ApiProperty({ example: '0.00', description: 'Banco menos registrado' })
  difference!: string;
}

export class StatementReviewResponse {
  @ApiProperty({ type: [StatementResponse] })
  statements!: StatementResponse[];

  @ApiProperty({ description: 'De todos os meses' })
  pendingCount!: number;

  @ApiProperty({ type: BalanceComparison, nullable: true })
  balance!: BalanceComparison | null;

  @ApiProperty({ type: [LineResponse] })
  lines!: LineResponse[];

  @ApiProperty({
    type: [RecordResponse],
    description: 'Registros dos dias cobertos pelos extratos que não apareceram neles',
  })
  missing!: RecordResponse[];
}
