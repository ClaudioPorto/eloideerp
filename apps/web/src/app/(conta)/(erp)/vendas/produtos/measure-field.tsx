'use client';

import { Field, SelectField } from '../../../../../components/form';
import type { Product } from '../../../../../lib/session';
import { UNITS } from '../../../../../lib/stock';

export interface Measured {
  quantity: string;
  /** Uma das medidas da unidade, como "g". */
  measure: string;
}

interface MeasureFieldProps {
  label: string;
  unit: Product['unit'];
  value: Measured;
  onChange: (value: Measured) => void;
}

/** Quantidade na medida que a pessoa preferir: 250 g ou 0,25 kg. */
export function MeasureField({ label, unit, value, onChange }: MeasureFieldProps) {
  const { measures } = UNITS[unit];
  const single = measures.length === 1;
  return (
    <div className={single ? '' : 'grid grid-cols-[1fr_6rem] gap-3'}>
      <Field
        label={single ? `${label} (${measures[0].label})` : label}
        name="quantity"
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        value={value.quantity}
        onChange={(event) => onChange({ ...value, quantity: event.target.value })}
      />
      {!single && (
        <SelectField
          label="Medida"
          name="measure"
          options={Object.fromEntries(measures.map((item) => [item.label, item.label]))}
          value={value.measure}
          onChange={(event) => onChange({ ...value, measure: event.target.value })}
        />
      )}
    </div>
  );
}
