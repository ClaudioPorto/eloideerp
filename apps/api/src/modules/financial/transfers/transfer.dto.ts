import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { fields, NamedReference, ReasonResponse } from '../entries/entry.dto.ts';
import type { NewTransfer } from './transfers.service.ts';

const DATE_MESSAGE = 'Informe a data da transferência, até hoje.';

export const newTransferSchema: z.ZodType<NewTransfer> = z
  .object(
    {
      id: fields.id,
      fromAccountId: z.uuid('Escolha a conta de origem.'),
      toAccountId: z.uuid('Escolha a conta de destino.'),
      amount: fields.amount,
      transferDate: z.iso
        .date(DATE_MESSAGE)
        .refine((date) => date <= todayInBrazil(), DATE_MESSAGE),
    },
    'Dados inválidos.',
  )
  .refine(
    ({ fromAccountId, toAccountId }) => fromAccountId.toLowerCase() !== toAccountId.toLowerCase(),
    'Escolha duas contas diferentes.',
  );

class TransferData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Texto, com ponto e até duas casas decimais' })
  amount!: string;

  @ApiProperty({ format: 'date', description: 'Dia em que o dinheiro mudou de conta' })
  transferDate!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewTransferRequest extends TransferData {
  @ApiProperty({ format: 'uuid', description: 'Conta de onde o dinheiro sai' })
  fromAccountId!: string;

  @ApiProperty({ format: 'uuid', description: 'Conta que recebe o dinheiro' })
  toAccountId!: string;
}

export class TransferResponse extends TransferData {
  @ApiProperty({ type: NamedReference })
  from!: NamedReference;

  @ApiProperty({ type: NamedReference })
  to!: NamedReference;

  @ApiProperty({ type: ReasonResponse, nullable: true })
  reversal!: ReasonResponse | null;
}
