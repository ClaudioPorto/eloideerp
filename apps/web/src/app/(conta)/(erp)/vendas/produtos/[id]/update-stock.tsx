'use client';

import { ClipboardCheck, PackagePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AddForm } from '../../../../../../components/add-form';
import { type Choice, ChoiceField } from '../../../../../../components/choice-field';
import { Field, text } from '../../../../../../components/form';
import { moveStock } from '../../../../../../lib/sales-client';
import type { Product } from '../../../../../../lib/session';
import {
  entryMeasures,
  formatStock,
  isZero,
  measuresOf,
  parseMeasured,
} from '../../../../../../lib/stock';
import { UNITS } from '../../../../../../lib/units';
import { useRequestId } from '../../../../../../lib/use-request-id';
import { MeasureField } from '../measure-field';

type Kind = 'ENTRY' | 'LOSS' | 'COUNT';

const KINDS: Choice<Kind>[] = [
  { value: 'ENTRY', label: 'Chegou', hint: 'Comprei ou recebi', icon: PackagePlus },
  { value: 'COUNT', label: 'Contei', hint: 'O total que tenho', icon: ClipboardCheck },
  { value: 'LOSS', label: 'Saiu ou perdi', hint: 'Estragou, usei ou dei', icon: Trash2 },
];

const QUESTIONS: Record<Kind, string> = {
  ENTRY: 'Quanto chegou?',
  COUNT: 'Quanto tem agora?',
  LOSS: 'Quanto saiu?',
};

export function UpdateStock({ companyId, product }: { companyId: string; product: Product }) {
  const withRequestId = useRequestId();
  const empty = { quantity: '', measure: UNITS[product.unit].label };
  // Sem saldo ainda, o primeiro passo é dizer quanto tem.
  const [kind, setKind] = useState<Kind>(product.stock === null ? 'COUNT' : 'ENTRY');
  const [amount, setAmount] = useState(empty);
  // O que chega pode ser contado em caixas; o que se conta ou se perde, não.
  const measures = kind === 'ENTRY' ? entryMeasures(product) : measuresOf(product.unit);
  const arrived = parseMeasured(amount.quantity, measures, amount.measure);
  const converts = !measuresOf(product.unit).some(({ label }) => label === amount.measure);
  return (
    <AddForm
      label="Atualizar estoque"
      submit={async (data) => {
        const quantity = parseMeasured(amount.quantity, measures, amount.measure);
        if (quantity === null || (kind !== 'COUNT' && isZero(quantity))) {
          return { ok: false, message: 'Informe a quantidade, como 2 ou 1,5.' };
        }
        const note = text(data, 'note').trim() || null;
        const result = await withRequestId((id) =>
          moveStock(companyId, product.id, { id, kind, quantity, note }),
        );
        if (result.ok) {
          setAmount(empty);
          setKind('ENTRY');
        }
        return result;
      }}
    >
      <ChoiceField
        label="O que aconteceu?"
        name="kind"
        choices={KINDS}
        value={kind}
        onChange={(kind) => {
          setKind(kind);
          setAmount(empty);
        }}
      />
      <MeasureField
        label={QUESTIONS[kind]}
        measures={measures}
        value={amount}
        onChange={setAmount}
      />
      {converts && arrived && <p>Entra no estoque: {formatStock(arrived, product.unit)}.</p>}
      <Field
        label="Observação, se quiser"
        name="note"
        autoComplete="off"
        required={false}
        maxLength={140}
      />
    </AddForm>
  );
}
